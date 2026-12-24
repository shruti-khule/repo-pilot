from contextlib import asynccontextmanager

from fastapi import FastAPI

from app.config import get_settings
from app.db import init_db
from app.integrations.github_client import GitHubClient
from app.integrations.llm_client import LLMClient
from app.integrations.voyage_client import VoyageClient
from app.log_utils import setup_logging
from app.routers import repos
from app.store import RepoStore


@asynccontextmanager
async def lifespan(app: FastAPI):
    # Startup: create long-lived resources once and share them via app.state.
    settings = get_settings()
    setup_logging(settings.log_level)
    init_db(settings.db_path)
    app.state.store = RepoStore(settings.db_path)
    app.state.store.fail_interrupted_ingests()
    app.state.store.backfill_search_index()
    app.state.github = GitHubClient(token=settings.github_token, timeout=settings.github_timeout)
    # Optional: without a Voyage key, everything still works with keyword search only.
    app.state.embedder = (
        VoyageClient(
            settings.voyage_api_key, settings.voyage_model,
            settings.voyage_tokens_per_minute, settings.voyage_requests_per_minute,
        )
        if settings.voyage_api_key else None
    )
    # Optional too: without an LLM key, search works but /ask returns 409.
    app.state.llm = (
        LLMClient(settings.llm_api_key, settings.llm_base_url, settings.llm_model, settings.llm_max_tokens)
        if settings.llm_api_key else None
    )
    yield
    # Shutdown: release them cleanly.
    await app.state.github.close()
    if app.state.embedder:
        await app.state.embedder.close()
    if app.state.llm:
        await app.state.llm.close()


app = FastAPI(title="RepoPilot API", lifespan=lifespan)
app.include_router(repos.router)
