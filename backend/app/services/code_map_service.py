import ast
import asyncio
import logging
import re
from collections import Counter, deque
from pathlib import Path, PurePosixPath

from app.code_map import ImportEdge, build_module_index, find_usages, parse_imports
from app.log_utils import Stopwatch, result, timed
from app.schemas import (
    CodeMapOverview, DirectImpact, FileMap, ImpactReport, ImportRef, IndirectImpact, MapNode, Usage,
)
from app.services.search_service import RepoNotFound, RepoNotReady
from app.store import RepoStore

log = logging.getLogger(__name__)

ENTRY_FILE_NAMES = {"main.py", "__main__.py", "cli.py", "app.py", "manage.py", "wsgi.py", "asgi.py"}
MAIN_GUARD_RE = re.compile(r"""__name__\s*==\s*['"]__main__['"]""")


class FileNotInRepo(Exception):
    pass


class SymbolNotFound(Exception):
    pass


def is_test_path(path: str) -> bool:
    p = PurePosixPath(path)
    return (
        any(part in ("test", "tests", "testing") for part in p.parts[:-1])
        or p.name.startswith("test_") or p.name.endswith("_test.py") or p.name == "conftest.py"
    )


def top_level_definitions(source: str) -> dict[str, int]:
    """Names defined at module level (functions, classes, assignments) -> line."""
    try:
        tree = ast.parse(source)
    except (SyntaxError, ValueError):
        return {}
    found = {}
    for node in tree.body:
        if isinstance(node, (ast.FunctionDef, ast.AsyncFunctionDef, ast.ClassDef)):
            found[node.name] = node.lineno
        elif isinstance(node, (ast.Assign, ast.AnnAssign)):
            targets = node.targets if isinstance(node, ast.Assign) else [node.target]
            for t in targets:
                if isinstance(t, ast.Name):
                    found.setdefault(t.id, node.lineno)
    return found


class CodeMapService:
    def __init__(self, store: RepoStore):
        self.store = store

    # ---- building ---------------------------------------------------------------

    def _repo_dir(self, repo_id: int) -> Path:
        repo = self.store.get_repo(repo_id)
        if repo is None:
            raise RepoNotFound(f"No ingested repo with id {repo_id}")
        if repo.status != "ready":
            raise RepoNotReady(f"Repo is {repo.status}, not ready")
        return Path(self.store.get_local_path(repo_id))

    def _read(self, repo_dir: Path, path: str) -> str:
        return (repo_dir / path).read_text(encoding="utf-8", errors="replace")

    def _ensure_graph(self, repo_id: int) -> Path:
        """Build the import graph the first time it's needed (also covers repos ingested earlier)."""
        repo_dir = self._repo_dir(repo_id)
        if self.store.has_import_graph(repo_id):
            return repo_dir
        with timed(log, f"Building import graph for repo {repo_id}"):
            paths = [f.path for f in self.store.list_files(repo_id, "Python")]
            index = build_module_index(paths)
            edges: list[ImportEdge] = []
            for path in paths:
                edges.extend(parse_imports(path, self._read(repo_dir, path), index))
            self.store.save_import_graph(repo_id, edges)
        log.info("Import graph: %d Python files, %d imports", len(paths), len(edges))
        return repo_dir

    # ---- views ------------------------------------------------------------------

    async def overview(self, repo_id: int) -> CodeMapOverview:
        watch = Stopwatch()
        m = await asyncio.to_thread(self._overview, repo_id)
        result("map", repo=repo_id, files=len(m.files), edges=len(m.edges), entry_points=m.entry_points,
               public_api=m.public_api, core=[n.path for n in m.core[:5]],
               external=list(m.external)[:5], took=watch.seconds)
        return m

    async def file_map(self, repo_id: int, path: str) -> FileMap:
        watch = Stopwatch()
        f = await asyncio.to_thread(self._file_map, repo_id, path)
        result("map.file", repo=repo_id, path=path, imports=len(f.imports), imported_by=len(f.imported_by),
               importers=sorted({i.path for i in f.imported_by})[:8], external=f.external[:5], took=watch.seconds)
        return f

    async def impact(self, repo_id: int, path: str, symbol: str, max_depth: int = 3) -> ImpactReport:
        watch = Stopwatch()
        try:
            r = await asyncio.to_thread(self._impact, repo_id, path, symbol, max_depth)
        except (FileNotInRepo, SymbolNotFound) as e:
            result("impact", repo=repo_id, target=f"{path}::{symbol}", error=str(e), took=watch.seconds)
            raise
        result("impact", repo=repo_id, target=f"{path}::{symbol}", defined_at=r.defined_at,
               direct=len(r.direct), indirect=len(r.indirect), tests=len(r.tests),
               direct_files=[d.path for d in r.direct][:8],
               usages=sum(len(d.usages) for d in r.direct), note="class-level" if r.note else None,
               took=watch.seconds)
        return r

    def _overview(self, repo_id: int) -> CodeMapOverview:
        repo_dir = self._ensure_graph(repo_id)
        paths = [f.path for f in self.store.list_files(repo_id, "Python")]
        edges = self.store.list_imports(repo_id)

        internal = sorted({(e.src_path, e.dst_path) for e in edges if e.dst_path})
        out_deg = Counter(src for src, _ in internal)
        in_deg = Counter(dst for _, dst in internal)
        nodes = [MapNode(path=p, imports=out_deg[p], imported_by=in_deg[p]) for p in paths]

        # Core = most imported by the project's own code. Tests are left out of this count:
        # in a library, every test imports the package, which says nothing about its design.
        app_in_deg = Counter(dst for src, dst in internal if not is_test_path(src))
        core = sorted((n for n in nodes if app_in_deg[n.path] and not is_test_path(n.path)),
                      key=lambda n: (-app_in_deg[n.path], n.path))[:10]
        entry_points = [
            n.path for n in nodes
            if n.imported_by == 0 and not is_test_path(n.path)
            and (PurePosixPath(n.path).name in ENTRY_FILE_NAMES
                 or MAIN_GUARD_RE.search(self._read(repo_dir, n.path)))
        ]
        external_users: dict[str, set[str]] = {}
        for e in edges:
            top = e.module.split(".")[0]
            if e.dst_path is None and top and top != "__future__":
                external_users.setdefault(top, set()).add(e.src_path)
        external = dict(sorted(((k, len(v)) for k, v in external_users.items()), key=lambda kv: (-kv[1], kv[0])))

        # A library has no main script: its "front door" is the package __init__.py that
        # re-exports the public API. Use the one that imports the most project files.
        public_api = max(
            (n for n in nodes if PurePosixPath(n.path).name == "__init__.py" and not is_test_path(n.path)
             and n.imports),
            key=lambda n: (n.imports, -n.path.count("/")), default=None,
        )
        return CodeMapOverview(
            files=nodes, edges=internal, core=core, entry_points=entry_points, external=external,
            public_api=public_api.path if public_api else None,
        )

    def _file_map(self, repo_id: int, path: str) -> FileMap:
        self._ensure_graph(repo_id)
        if path not in {f.path for f in self.store.list_files(repo_id, "Python")}:
            raise FileNotInRepo(f"No Python file {path!r} in this repo")
        outgoing = self.store.list_imports(repo_id, src_path=path)
        incoming = self.store.list_imports(repo_id, dst_path=path)
        return FileMap(
            path=path,
            imports=[ImportRef(path=e.dst_path, module=e.module, names=list(e.names), line=e.line)
                     for e in outgoing if e.dst_path],
            external=sorted({e.module for e in outgoing if not e.dst_path}),
            imported_by=[ImportRef(path=e.src_path, module=e.module, names=list(e.names), line=e.line)
                         for e in incoming],
        )

    def _impact(self, repo_id: int, path: str, symbol: str, max_depth: int) -> ImpactReport:
        repo_dir = self._ensure_graph(repo_id)
        if path not in {f.path for f in self.store.list_files(repo_id, "Python")}:
            raise FileNotInRepo(f"No Python file {path!r} in this repo")

        # Imports name top-level things, so for Class.method we track the class.
        note = None
        name = symbol.split(".")[0]
        if name != symbol:
            note = (f"Showing every use of {name}: which calls reach {symbol} on an instance "
                    "can't be known without running the code.")
        defined = top_level_definitions(self._read(repo_dir, path))
        if name not in defined:
            raise SymbolNotFound(f"{name!r} is not defined at the top level of {path}")

        # 1. Direct: files that import this file AND actually use the symbol.
        direct: dict[str, DirectImpact] = {}
        for edge in self.store.list_imports(repo_id, dst_path=path):
            if name not in edge.names and not edge.module_ref and "*" not in edge.names:
                continue  # imported other names from this file, not ours
            usages = find_usages(self._read(repo_dir, edge.src_path), name, edge)
            if not usages:
                continue
            entry = direct.setdefault(edge.src_path, DirectImpact(
                path=edge.src_path, import_line=edge.line, usages=[], is_test=is_test_path(edge.src_path),
            ))
            seen = {u.line for u in entry.usages}
            entry.usages += [Usage(line=u.line, code=u.code) for u in usages if u.line not in seen]

        # 2. Indirect: walk "who imports this file" outward from the direct users (breadth-first).
        indirect: list[IndirectImpact] = []
        visited = {path, *direct}
        queue = deque((p, [p]) for p in direct)
        while queue:
            current, chain = queue.popleft()
            if len(chain) > max_depth:
                continue
            for edge in self.store.list_imports(repo_id, dst_path=current):
                if edge.src_path in visited:
                    continue
                visited.add(edge.src_path)
                via = [*chain, edge.src_path]
                indirect.append(IndirectImpact(path=edge.src_path, via=via, is_test=is_test_path(edge.src_path)))
                queue.append((edge.src_path, via))

        return ImpactReport(
            path=path, symbol=symbol, defined_at=defined[name],
            direct=sorted(direct.values(), key=lambda d: d.path),
            indirect=indirect,
            tests=sorted([d.path for d in direct.values() if d.is_test] + [i.path for i in indirect if i.is_test]),
            note=note,
        )
