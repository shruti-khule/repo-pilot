import asyncio
import shutil
import tarfile
import tempfile
from collections import Counter
from pathlib import Path, PurePosixPath

from app.chunking import Chunk, chunk_file
from app.config import Settings
from app.integrations.github_client import GitHubClient
from app.schemas import IngestResult
from app.store import FileInfo, RepoStore
from app.services.repo_service import parse_repo_url

# Folders that are generated, vendored or tooling: never useful for answering questions.
IGNORED_DIRS = {
    ".git", "node_modules", "vendor", "dist", "build", "target", "out",
    "__pycache__", ".venv", "venv", ".tox", ".mypy_cache", ".pytest_cache",
    ".next", ".idea", ".vscode", "coverage",
}

# Lockfiles are huge, machine-written and say nothing about how the code works.
IGNORED_FILES = {
    "package-lock.json", "yarn.lock", "pnpm-lock.yaml", "uv.lock", "poetry.lock",
    "Pipfile.lock", "Cargo.lock", "Gemfile.lock", "composer.lock", "go.sum",
}


# File extension -> language name. Good enough for filtering and for picking a chunker later.
LANGUAGES = {
    ".py": "Python", ".js": "JavaScript", ".jsx": "JavaScript", ".mjs": "JavaScript",
    ".ts": "TypeScript", ".tsx": "TypeScript", ".go": "Go", ".rs": "Rust", ".java": "Java",
    ".kt": "Kotlin", ".rb": "Ruby", ".php": "PHP", ".c": "C", ".h": "C", ".cpp": "C++",
    ".hpp": "C++", ".cs": "C#", ".swift": "Swift", ".scala": "Scala", ".sh": "Shell",
    ".sql": "SQL", ".html": "HTML", ".css": "CSS", ".scss": "SCSS", ".vue": "Vue",
    ".md": "Markdown", ".rst": "reStructuredText", ".json": "JSON", ".yaml": "YAML",
    ".yml": "YAML", ".toml": "TOML", ".xml": "XML",
}
SPECIAL_NAMES = {"Dockerfile": "Dockerfile", "Makefile": "Makefile"}


def detect_language(path: PurePosixPath) -> str | None:
    return SPECIAL_NAMES.get(path.name) or LANGUAGES.get(path.suffix.lower())


def count_lines(data: bytes) -> int:
    # The last line often has no trailing newline but is still a line.
    return data.count(b"\n") + (1 if data and not data.endswith(b"\n") else 0)


def skip_reason(path: PurePosixPath, size: int, max_file_bytes: int) -> str | None:
    """Return why a file should be skipped, or None to keep it. Content checks come later."""
    if any(part in IGNORED_DIRS for part in path.parts[:-1]):
        return "ignored_dir"
    if path.name in IGNORED_FILES:
        return "lockfile"
    if size > max_file_bytes:
        return "too_large"
    return None


def looks_binary(data: bytes) -> bool:
    # Same trick git uses: text files almost never contain a NUL byte.
    return b"\0" in data[:8192]


def extract_tarball(tar_path: Path, dest: Path, max_file_bytes: int) -> tuple[list[FileInfo], Counter]:
    """Unpack the source files we care about from `tar_path` into `dest`.

    Runs synchronously: call it from a thread so it doesn't block the event loop.
    """
    kept: list[FileInfo] = []
    skipped = Counter()
    with tarfile.open(tar_path, "r:gz") as tar:
        for member in tar:
            if not member.isfile():  # dirs are created as needed; symlinks etc. are skipped
                if not member.isdir():
                    skipped["not_regular_file"] += 1
                continue

            # GitHub wraps everything in one top folder like "owner-repo-abc1234/": drop it.
            parts = PurePosixPath(member.name).parts[1:]
            if not parts or ".." in parts:  # never write outside dest
                skipped["unsafe_path"] += 1
                continue
            rel = PurePosixPath(*parts)

            if reason := skip_reason(rel, member.size, max_file_bytes):
                skipped[reason] += 1
                continue

            data = tar.extractfile(member).read()
            if looks_binary(data):
                skipped["binary"] += 1
                continue

            target = dest / rel
            target.parent.mkdir(parents=True, exist_ok=True)
            target.write_bytes(data)
            kept.append(FileInfo(str(rel), detect_language(rel), len(data), count_lines(data)))
    return kept, skipped


def chunk_repo(repo_dir: Path, files: list[FileInfo], settings: Settings) -> dict[str, list[Chunk]]:
    """Read each kept file back from disk and split it into chunks. Blocking: run in a thread."""
    result = {}
    for f in files:
        # errors="replace": a stray non-UTF-8 byte shouldn't make us lose the whole file.
        text = (repo_dir / f.path).read_text(encoding="utf-8", errors="replace")
        result[f.path] = chunk_file(
            text, f.language, settings.chunk_lines, settings.chunk_overlap, settings.max_chunk_lines
        )
    return result


class IngestionInProgress(Exception):
    pass


class IngestionService:
    def __init__(self, github: GitHubClient, store: RepoStore, settings: Settings):
        self.github = github
        self.store = store
        self.settings = settings

    async def ingest(self, url: str, ref: str | None = None) -> IngestResult:
        owner, name = parse_repo_url(url)

        # 1. Pin to an exact commit, so line numbers we cite later never drift.
        if ref is None:
            ref = (await self.github.get_repo(owner, name))["default_branch"]
        sha = await self.github.get_commit_sha(owner, name, ref)

        # 2. The database, not the folder, now decides whether we already have it.
        existing = self.store.find_repo(owner, name, sha)
        if existing and existing.status == "ready":
            return IngestResult(repo=existing, files_skipped={}, cached=True)
        if existing and existing.status == "ingesting":
            raise IngestionInProgress(f"{owner}/{name}@{sha[:7]} is already being ingested")

        repo_dir = Path(self.settings.data_dir) / "repos" / owner / name / sha
        repo_id = self.store.start_ingest(owner, name, url, ref, sha, str(repo_dir))

        try:
            files, skipped = await self._download_and_extract(owner, name, sha, repo_dir)
            chunks = await asyncio.to_thread(chunk_repo, repo_dir, files, self.settings)
            await asyncio.to_thread(self.store.finish_ingest, repo_id, files, chunks)
        except Exception as e:
            # Record the failure so GET /repos/ingested shows what went wrong, then re-raise.
            self.store.fail_ingest(repo_id, str(e) or type(e).__name__)
            raise

        return IngestResult(repo=self.store.get_repo(repo_id), files_skipped=dict(skipped), cached=False)

    async def _download_and_extract(self, owner: str, name: str, sha: str, repo_dir: Path):
        # Download and unpack into a temp folder, then move it into place in one step.
        # If anything fails halfway, no half-written repo_dir is left behind.
        repo_dir.parent.mkdir(parents=True, exist_ok=True)
        with tempfile.TemporaryDirectory(dir=repo_dir.parent) as tmp:
            tmp = Path(tmp)
            tar_path = tmp / "repo.tar.gz"
            await self.github.download_tarball(owner, name, sha, tar_path, self.settings.max_tarball_bytes)

            staging = tmp / "files"
            staging.mkdir()
            files, skipped = await asyncio.to_thread(
                extract_tarball, tar_path, staging, self.settings.max_file_bytes
            )
            # A leftover folder from an earlier failed attempt would make move() nest inside it.
            if repo_dir.exists():
                shutil.rmtree(repo_dir)
            shutil.move(staging, repo_dir)
        return files, skipped
