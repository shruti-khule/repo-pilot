from fastapi import APIRouter, Depends, HTTPException, Query

from app.dependencies import get_ingestion_service, get_repo_service, get_search_service, get_store
from app.integrations.github_client import GitHubError
from app.schemas import ChunkRecord, FileRecord, IngestRequest, IngestResult, RepoRecord, RepoSummary, SearchHit
from app.services.ingestion_service import IngestionInProgress, IngestionService
from app.services.repo_service import RepoService
from app.services.search_service import RepoNotFound, RepoNotReady, SearchService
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
def search_repo(
    repo_id: int,
    q: str = Query(min_length=1, max_length=500),
    limit: int = Query(10, ge=1, le=50),
    service: SearchService = Depends(get_search_service),
):
    try:
        return service.search(repo_id, q, limit)
    except RepoNotFound as e:
        raise HTTPException(404, str(e))
    except RepoNotReady as e:
        raise HTTPException(409, str(e))
