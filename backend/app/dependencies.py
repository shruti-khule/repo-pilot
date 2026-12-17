from fastapi import Request

from app.config import get_settings
from app.integrations.github_client import GitHubClient
from app.services.ingestion_service import IngestionService
from app.services.repo_service import RepoService
from app.services.search_service import SearchService
from app.store import RepoStore


def get_github_client(request: Request) -> GitHubClient:
    return request.app.state.github


def get_store(request: Request) -> RepoStore:
    return request.app.state.store


def get_repo_service(request: Request) -> RepoService:
    return RepoService(get_github_client(request))


def get_ingestion_service(request: Request) -> IngestionService:
    return IngestionService(get_github_client(request), get_store(request), get_settings())


def get_search_service(request: Request) -> SearchService:
    return SearchService(get_store(request))
