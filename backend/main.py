from contextlib import asynccontextmanager
 
from fastapi import FastAPI
 
from app.config import get_settings
from app.integrations.github_client import GitHubClient
from app.routers import repos
from app.db import init_db
from app.store import RepoStore
 
 
@asynccontextmanager
async def lifespan(app: FastAPI):
    # Startup: create long-lived resources once and share them via app.state.
    settings = get_settings()
    init_db(settings.db_path)
    app.state.store = RepoStore(settings.db_path)
    app.state.store.fail_interrupted_ingests()
    app.state.github = GitHubClient(token=settings.github_token, timeout=settings.github_timeout)
    yield
    # Shutdown: release them cleanly.
    await app.state.github.close()
 
 
app = FastAPI(title="RepoPilot API", lifespan=lifespan)
app.include_router(repos.router)
 