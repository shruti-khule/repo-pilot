from datetime import datetime
from typing import Literal

from pydantic import BaseModel, Field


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


class AskRequest(BaseModel):
    question: str = Field(min_length=1, max_length=2000)
    top_k: int | None = Field(default=None, ge=1, le=20)   # None = settings.ask_top_k
    detail: Literal["brief", "detailed"] = "detailed"        # how long and structured the answer is


class Citation(BaseModel):
    """One [n] marker in the answer, resolved to the chunk it points at."""
    number: int
    chunk_id: int
    path: str
    start_line: int
    end_line: int


class AskResponse(BaseModel):
    answer: str
    citations: list[Citation]        # valid citations, in order of first use
    invalid_citations: list[int]     # numbers the model cited that we never sent it
    grounded: bool                   # True when there is at least one citation and none are invalid
    sources: list[SearchHit]         # every chunk sent to the model; sources[n-1] is snippet [n]
    retrieval_mode: str
    model: str                       # the model that actually answered
    finish_reason: str | None      # "length" means the answer was cut off


# ---- code map (feature 7) ----------------------------------------------------

class ImportRef(BaseModel):
    """One import statement, seen from either end."""
    path: str | None            # the other file (None for an external module)
    module: str
    names: list[str]            # what was imported by name; empty when the whole module was
    line: int                   # line of the import statement, in the importing file


class FileMap(BaseModel):
    path: str
    imports: list[ImportRef]          # repo files this file imports
    external: list[str]               # stdlib / third-party modules it imports
    imported_by: list[ImportRef]      # repo files that import this file (line is in THEIR file)


class MapNode(BaseModel):
    path: str
    imports: int                # how many repo files it imports
    imported_by: int            # how many repo files import it


class CodeMapOverview(BaseModel):
    files: list[MapNode]
    edges: list[tuple[str, str]]          # (importer, imported), repo files only
    core: list[MapNode]                   # most imported files: what everything else builds on
    entry_points: list[str]               # files nothing imports that look runnable
    public_api: str | None = None         # package __init__.py that re-exports the most (libraries)
    external: dict[str, int]              # top-level external package -> number of files using it


class Usage(BaseModel):
    line: int
    code: str


class DirectImpact(BaseModel):
    path: str
    import_line: int
    usages: list[Usage]         # lines that actually use the symbol
    is_test: bool


class IndirectImpact(BaseModel):
    path: str
    via: list[str]              # import chain from a direct user to this file
    is_test: bool


class ImpactReport(BaseModel):
    path: str
    symbol: str
    defined_at: int             # line where the symbol is defined
    direct: list[DirectImpact]
    indirect: list[IndirectImpact]
    tests: list[str]            # test files among direct and indirect users
    note: str | None = None     # limits of the analysis that apply to this answer


# ---- guided tour (feature 8) ---------------------------------------------------

class TourStop(BaseModel):
    number: int
    path: str
    reason: str                 # why it's on the tour, e.g. "Imported by 9 files"
    imports: int
    imported_by: int
    explanation: str            # Markdown with [n] citations
    citations: list[Citation]


class Tour(BaseModel):
    repo_id: int
    intro: str                  # what the project is and how the stops fit together
    intro_citations: list[Citation]
    stops: list[TourStop]
    sources: list[SearchHit]    # sources[n-1] is snippet [n]
    invalid_citations: list[int]
    grounded: bool              # every stop has a citation, and no citation is invalid
    model: str
    created_at: datetime
    cached: bool = False


# ---- compare two versions (feature 9) ------------------------------------------

class CompareRequest(BaseModel):
    base_id: int                # the older snapshot (repo id from /repos/ingested)
    head_id: int                # the newer snapshot of the same GitHub repo
    question: str = Field(min_length=1, max_length=2000)
    top_k: int | None = Field(default=None, ge=1, le=10)   # snippets per version


class VersionRef(BaseModel):
    repo_id: int
    ref: str
    sha: str


class CompareSource(SearchHit):
    version: Literal["base", "head", "both"]   # "both": identical code in both versions
    repo_id: int                                # the snapshot the line numbers belong to (head for "both")


class CompareCitation(Citation):
    version: Literal["base", "head", "both"]
    repo_id: int


class FileChange(BaseModel):
    path: str
    status: Literal["added", "removed", "modified", "unchanged"]


class CompareResponse(BaseModel):
    answer: str
    base: VersionRef
    head: VersionRef
    citations: list[CompareCitation]
    invalid_citations: list[int]
    grounded: bool                  # at least one citation, none invalid
    cites_both_versions: bool       # cites old code AND new code, as a claim about change should
    sources: list[CompareSource]    # sources[n-1] is snippet [n]
    changed_files: list[FileChange] # status of every file the snippets come from
    model: str
    finish_reason: str | None
