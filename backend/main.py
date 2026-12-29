import logging
import time
from contextlib import asynccontextmanager

from fastapi import FastAPI, Request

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
    setup_logging(settings.log_level, settings.log_file or None, settings.results_file or None)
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
http_log = logging.getLogger("app.http")


@app.middleware("http")
async def log_requests(request: Request, call_next):
    # One line per API call: which endpoint, its status, and how long the whole request took.
    start = time.perf_counter()
    response = await call_next(request)
    query = f"?{request.url.query}" if request.url.query else ""
    http_log.info("%s %s%s -> %d in %.1fs", request.method, request.url.path, query,
                  response.status_code, time.perf_counter() - start)
    return response

app.include_router(repos.router)
