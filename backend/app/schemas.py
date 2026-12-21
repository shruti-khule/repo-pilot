from datetime import datetime

from pydantic import BaseModel


class RepoSummary(BaseModel):
    name: str
    url: str
    description: str | None = None
    stars: int
    forks: int
    open_issues: int
    license: str | None = None
    default_branch: str
    created_at: datetime
    last_pushed_at: datetime
    languages: dict[str, int]
    top_contributors: list[str]
    latest_releases: list[str]


class IngestRequest(BaseModel):
    url: str
    ref: str | None = None  # branch, tag or commit; defaults to the repo's default branch


class RepoRecord(BaseModel):
    """One ingested repo at one commit, as stored in the `repos` table."""
    id: int
    owner: str
    name: str
    url: str
    ref: str
    sha: str
    status: str  # "ingesting" | "ready" | "failed"
    error: str | None = None
    file_count: int
    created_at: datetime
    updated_at: datetime


class FileRecord(BaseModel):
    """One source file of an ingested repo, as stored in the `files` table."""
    path: str
    language: str | None = None
    size_bytes: int
    line_count: int


class ChunkRecord(BaseModel):
    """One piece of a file, with the exact lines it came from."""
    id: int
    path: str
    start_line: int
    end_line: int
    kind: str
    symbol: str | None = None
    content: str


class SearchHit(ChunkRecord):
    score: float          # higher is better; its scale depends on the mode
    sources: list[str]    # which searches found it: "keyword", "semantic"


class IngestResult(BaseModel):
    repo: RepoRecord
    files_skipped: dict[str, int]  # reason -> count (empty when cached)
    cached: bool  # True if this commit was already ingested
    embedded_chunks: int = 0
    embedding_error: str | None = None  # keyword search still works if this is set
