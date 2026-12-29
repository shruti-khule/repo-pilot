from fastapi import Request

from app.config import get_settings
from app.integrations.github_client import GitHubClient
from app.integrations.llm_client import LLMClient
from app.integrations.voyage_client import VoyageClient
from app.services.ask_service import AskService
from app.services.code_map_service import CodeMapService
from app.services.tour_service import TourService
from app.services.compare_service import CompareService
from app.services.embedding_service import EmbeddingService
from app.services.ingestion_service import IngestionService
from app.services.repo_service import RepoService
from app.services.search_service import SearchService
from app.store import RepoStore


def get_github_client(request: Request) -> GitHubClient:
    return request.app.state.github


def get_store(request: Request) -> RepoStore:
    return request.app.state.store


def get_embedder(request: Request) -> VoyageClient | None:
    return request.app.state.embedder


def get_embedding_service(request: Request) -> EmbeddingService | None:
    embedder = get_embedder(request)
    return EmbeddingService(get_store(request), embedder) if embedder else None


def get_repo_service(request: Request) -> RepoService:
    return RepoService(get_github_client(request))


def get_ingestion_service(request: Request) -> IngestionService:
    return IngestionService(
        get_github_client(request), get_store(request), get_settings(), get_embedding_service(request)
    )


def get_search_service(request: Request) -> SearchService:
    return SearchService(get_store(request), get_embedder(request))


def get_ask_service(request: Request) -> AskService | None:
    llm: LLMClient | None = request.app.state.llm
    if llm is None:
        return None
    return AskService(get_search_service(request), llm, get_settings().ask_top_k)


def get_code_map_service(request: Request) -> CodeMapService:
    return CodeMapService(get_store(request))


def get_tour_service(request: Request) -> TourService | None:
    llm: LLMClient | None = request.app.state.llm
    if llm is None:
        return None
    return TourService(get_store(request), get_code_map_service(request), llm)


def get_compare_service(request: Request) -> CompareService | None:
    llm: LLMClient | None = request.app.state.llm
    if llm is None:
        return None
    return CompareService(get_store(request), get_search_service(request), llm)
