from fastapi import APIRouter, Depends, HTTPException, Query

from app.dependencies import (
    get_ask_service, get_code_map_service, get_compare_service, get_tour_service, get_embedding_service, get_ingestion_service, get_repo_service, get_search_service, get_store,
)
from app.integrations.github_client import GitHubError
from app.schemas import (
    AskRequest, AskResponse, ChunkRecord, CodeMapOverview, FileMap, ImpactReport, FileRecord, IngestRequest, IngestResult, RepoRecord, RepoSummary, SearchHit, Tour,
    CompareRequest, CompareResponse,
)
from app.integrations.llm_client import LLMError
from app.services.ask_service import AskService
from app.services.code_map_service import CodeMapService, FileNotInRepo, SymbolNotFound
from app.services.tour_service import TourService
from app.services.compare_service import CompareService, NotSameRepo
from app.services.ingestion_service import IngestionInProgress, IngestionService
from app.services.repo_service import RepoService
from app.integrations.voyage_client import VoyageError
from app.services.embedding_service import EmbeddingService
from app.services.search_service import (
    RepoNotFound, RepoNotReady, SearchMode, SearchService, SemanticUnavailable,
)
from app.store import RepoStore

router = APIRouter(prefix="/repos", tags=["repos"])


@router.get("", response_model=RepoSummary)
async def get_repo(url: str, service: RepoService = Depends(get_repo_service)):
    try:
        return await service.get_repo_summary(url)
    except ValueError as e:
        raise HTTPException(400, str(e))
    except GitHubError as e:
        raise HTTPException(e.status_code, e.message)


@router.post("/ingest", response_model=IngestResult)
async def ingest_repo(body: IngestRequest, service: IngestionService = Depends(get_ingestion_service)):
    try:
        return await service.ingest(body.url, body.ref)
    except ValueError as e:
        raise HTTPException(400, str(e))
    except IngestionInProgress as e:
        raise HTTPException(409, str(e))
    except GitHubError as e:
        raise HTTPException(e.status_code, e.message)


@router.get("/ingested", response_model=list[RepoRecord])
def list_ingested(store: RepoStore = Depends(get_store)):
    return store.list_repos()


@router.get("/ingested/{repo_id}", response_model=RepoRecord)
def get_ingested(repo_id: int, store: RepoStore = Depends(get_store)):
    repo = store.get_repo(repo_id)
    if repo is None:
        raise HTTPException(404, "No ingested repo with that id")
    return repo


@router.get("/ingested/{repo_id}/files", response_model=list[FileRecord])
def list_ingested_files(repo_id: int, language: str | None = None, store: RepoStore = Depends(get_store)):
    if store.get_repo(repo_id) is None:
        raise HTTPException(404, "No ingested repo with that id")
    return store.list_files(repo_id, language)


@router.get("/ingested/{repo_id}/chunks", response_model=list[ChunkRecord])
def list_ingested_chunks(
    repo_id: int, path: str | None = None, limit: int = 100, store: RepoStore = Depends(get_store)
):
    if store.get_repo(repo_id) is None:
        raise HTTPException(404, "No ingested repo with that id")
    return store.list_chunks(repo_id, path, min(limit, 1000))


@router.get("/ingested/{repo_id}/search", response_model=list[SearchHit])
async def search_repo(
    repo_id: int,
    q: str = Query(min_length=1, max_length=500),
    limit: int = Query(10, ge=1, le=50),
    mode: SearchMode = "hybrid",
    service: SearchService = Depends(get_search_service),
):
    try:
        return await service.search(repo_id, q, limit, mode)
    except RepoNotFound as e:
        raise HTTPException(404, str(e))
    except (RepoNotReady, SemanticUnavailable) as e:
        raise HTTPException(409, str(e))
    except VoyageError as e:
        raise HTTPException(502, str(e))


@router.post("/ingested/{repo_id}/embed")
async def embed_repo(
    repo_id: int,
    store: RepoStore = Depends(get_store),
    service: EmbeddingService | None = Depends(get_embedding_service),
):
    """Embed any chunks that don't have a vector yet (repos ingested before feature 5, or a retry)."""
    if service is None:
        raise HTTPException(409, "Embeddings are not configured: set VOYAGE_API_KEY in .env")
    repo = store.get_repo(repo_id)
    if repo is None:
        raise HTTPException(404, "No ingested repo with that id")
    if repo.status != "ready":
        raise HTTPException(409, f"Repo is {repo.status}, not ready")
    try:
        return {"embedded_chunks": await service.embed_repo(repo_id)}
    except VoyageError as e:
        raise HTTPException(502, str(e))


@router.post("/ingested/{repo_id}/ask", response_model=AskResponse)
async def ask_repo(
    repo_id: int,
    body: AskRequest,
    service: AskService | None = Depends(get_ask_service),
):
    """Answer a question from the repo's code, citing snippets as [n]; citations are checked."""
    if service is None:
        raise HTTPException(409, "No LLM configured: set LLM_API_KEY in .env")
    try:
        return await service.ask(repo_id, body.question, body.top_k, body.detail)
    except RepoNotFound as e:
        raise HTTPException(404, str(e))
    except RepoNotReady as e:
        raise HTTPException(409, str(e))
    except (VoyageError, LLMError) as e:
        raise HTTPException(502, str(e))


# ---- code map (feature 7) ----------------------------------------------------
# Python only for now. The graph is built from the stored snapshot on first use.

def _map_errors(e: Exception) -> HTTPException:
    if isinstance(e, (RepoNotFound, FileNotInRepo, SymbolNotFound)):
        return HTTPException(404, str(e))
    if isinstance(e, RepoNotReady):
        return HTTPException(409, str(e))
    raise e


@router.get("/ingested/{repo_id}/map", response_model=CodeMapOverview)
async def code_map(repo_id: int, service: CodeMapService = Depends(get_code_map_service)):
    """Every Python file with its import counts, the import edges, core files and entry points."""
    try:
        return await service.overview(repo_id)
    except (RepoNotFound, RepoNotReady) as e:
        raise _map_errors(e)


@router.get("/ingested/{repo_id}/map/file", response_model=FileMap)
async def code_map_file(repo_id: int, path: str, service: CodeMapService = Depends(get_code_map_service)):
    """What one file imports, and which files import it, with the import line numbers."""
    try:
        return await service.file_map(repo_id, path)
    except (RepoNotFound, RepoNotReady, FileNotInRepo) as e:
        raise _map_errors(e)


@router.get("/ingested/{repo_id}/map/impact", response_model=ImpactReport)
async def code_map_impact(
    repo_id: int,
    path: str,
    symbol: str = Query(min_length=1, max_length=200),
    depth: int = Query(3, ge=1, le=6),
    service: CodeMapService = Depends(get_code_map_service),
):
    """What could break if `symbol` in `path` changes: files using it (with lines) and files that depend on those."""
    try:
        return await service.impact(repo_id, path, symbol, depth)
    except (RepoNotFound, RepoNotReady, FileNotInRepo, SymbolNotFound) as e:
        raise _map_errors(e)


# ---- guided tour (feature 8) -------------------------------------------------

@router.get("/ingested/{repo_id}/tour", response_model=Tour)
async def repo_tour(
    repo_id: int,
    stops: int = Query(6, ge=2, le=10),
    refresh: bool = False,
    service: TourService | None = Depends(get_tour_service),
):
    """An onboarding path: entry points, then the most imported files, each explained with citations.
    Cached per repo; pass refresh=true to write a new one (costs one LLM call)."""
    if service is None:
        raise HTTPException(409, "No LLM configured: set LLM_API_KEY in .env")
    try:
        return await service.tour(repo_id, stops, refresh)
    except RepoNotFound as e:
        raise HTTPException(404, str(e))
    except RepoNotReady as e:
        raise HTTPException(409, str(e))
    except LLMError as e:
        raise HTTPException(502, str(e))


# ---- compare two versions (feature 9) ------------------------------------------

@router.get("/ingested/{repo_id}/versions", response_model=list[RepoRecord])
def list_versions(repo_id: int, store: RepoStore = Depends(get_store)):
    """Every ready snapshot of the same GitHub repo (including this one), newest first."""
    repo = store.get_repo(repo_id)
    if repo is None:
        raise HTTPException(404, "No ingested repo with that id")
    return store.list_versions(repo.owner, repo.name)


@router.post("/compare", response_model=CompareResponse)
async def compare_versions(body: CompareRequest, service: CompareService | None = Depends(get_compare_service)):
    """How did something change between two snapshots? Cites snippets from both, and checks them."""
    if service is None:
        raise HTTPException(409, "No LLM configured: set LLM_API_KEY in .env")
    if body.base_id == body.head_id:
        raise HTTPException(400, "Pick two different versions")
    try:
        return await service.compare(body.base_id, body.head_id, body.question, body.top_k)
    except NotSameRepo as e:
        raise HTTPException(400, str(e))
    except RepoNotFound as e:
        raise HTTPException(404, str(e))
    except RepoNotReady as e:
        raise HTTPException(409, str(e))
    except (VoyageError, LLMError) as e:
        raise HTTPException(502, str(e))
