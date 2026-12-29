from functools import lru_cache

from pydantic_settings import BaseSettings, SettingsConfigDict


class Settings(BaseSettings):
    """All app config, read once from environment variables or a .env file."""

    model_config = SettingsConfigDict(env_file=".env", extra="ignore")

    github_token: str | None = None
    github_timeout: float = 10.0
    log_level: str = "INFO"   # DEBUG shows every Voyage batch
    # Every log line also goes to log_file. RESULT lines (one per pipeline step, handy for
    # docs/TEST_RESULTS.md) also go to results_file on their own. Set either to "" to turn it off.
    log_file: str = "logs/repo_pilot.log"
    results_file: str = "logs/results.log"

    # Ingestion
    data_dir: str = "data"                       # where repos are unpacked
    max_file_bytes: int = 500_000                # skip single files bigger than this
    max_tarball_bytes: int = 200_000_000         # refuse to download repos bigger than this

    # Chunking
    chunk_lines: int = 60         # window size for non-Python files (and long functions)
    chunk_overlap: int = 10       # lines repeated between neighbouring windows
    max_chunk_lines: int = 100    # a Python def/class longer than this gets split further

    # Embeddings: Voyage AI only. voyage-code-4 is their code model and includes 200M free tokens.
    voyage_api_key: str | None = None    # leave empty to run with keyword search only
    voyage_model: str = "voyage-code-4"
    # Your account's rate limits (Voyage dashboard -> Rate Limits). The client paces itself to
    # stay under them. Defaults suit a free account WITHOUT a payment method, which is very slow.
    # After adding a payment method (free tokens still apply), voyage-code-4 allows 8M tokens and
    # 2000 requests per minute: set VOYAGE_TOKENS_PER_MINUTE=1000000 and VOYAGE_REQUESTS_PER_MINUTE=1000.
    voyage_tokens_per_minute: int = 10_000
    voyage_requests_per_minute: int = 3

    # Answering questions. Any OpenAI-compatible chat API works. Default: Groq's free tier
    # (no card; get a key at console.groq.com/keys). For Gemini's free tier instead use
    # LLM_BASE_URL=https://generativelanguage.googleapis.com/v1beta/openai and a Gemini model name.
    llm_api_key: str | None = None
    llm_base_url: str = "https://api.groq.com/openai/v1"
    llm_model: str = "openai/gpt-oss-120b"
    # Answer length cap. gpt-oss spends part of this on hidden reasoning before it writes, so a
    # detailed answer needs room. Free tiers count it against tokens per minute.
    llm_max_tokens: int = 3000
    ask_top_k: int = 6               # chunks sent to the model; 6 fits Groq's free 8K tokens/minute

    # Database
    db_path: str = "data/repo_pilot.db"


@lru_cache
def get_settings() -> Settings:
    return Settings()
