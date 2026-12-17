from functools import lru_cache
 
from pydantic_settings import BaseSettings, SettingsConfigDict
 
 
class Settings(BaseSettings):
    """All app config, read once from environment variables or a .env file."""

    model_config = SettingsConfigDict(env_file=".env", extra="ignore")

    github_token: str | None = None
    github_timeout: float = 10.0

    # Ingestion
    data_dir: str = "data"                       # where repos are unpacked
    max_file_bytes: int = 500_000                # skip single files bigger than this
    max_tarball_bytes: int = 200_000_000
    db_path: str = "data/repo_pilot.db"
 
@lru_cache
def get_settings() -> Settings:
    return Settings()
 