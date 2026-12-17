from fastapi import Request
 
from app.integrations.github_client import GitHubClient
from app.services.repo_service import RepoService
from app.services.ingestion_service import IngestionService
from app.config import get_settings
from app.store import RepoStore
 
 
def get_github_client(request: Request) -> GitHubClient:
    return request.app.state.github
 
 
def get_repo_service(request: Request) -> RepoService:
    return RepoService(get_github_client(request))

def get_store(request: Request) -> RepoStore:
    return request.app.state.store
 
def get_ingestion_service(request: Request) -> IngestionService:
    return IngestionService(get_github_client(request), get_store(request), get_settings())