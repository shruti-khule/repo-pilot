import logging
import time

from app.integrations.voyage_client import VoyageClient, estimate_tokens
from app.log_utils import result
from app.schemas import ChunkRecord
from app.store import RepoStore
from app.vectors import to_blob

log = logging.getLogger(__name__)

MAX_EMBED_CHARS = 6000  # stay well under the model's token limit, even for long minified lines


def embedding_text(chunk: ChunkRecord) -> str:
    """What we actually embed: the code plus where it lives. The path and symbol name carry
    a lot of meaning ("auth/middleware.py", "verify_token") that helps the match."""
    header = f"File: {chunk.path}"
    if chunk.symbol:
        header += f"\nSymbol: {chunk.symbol}"
    return f"{header}\n\n{chunk.content}"[:MAX_EMBED_CHARS]


class EmbeddingService:
    def __init__(self, store: RepoStore, client: VoyageClient):
        self.store = store
        self.client = client

    async def embed_repo(self, repo_id: int, save_every: int = 32) -> int:
        """Embed every chunk of the repo that has no vector yet. Safe to call again after a
        failure: it saves every `save_every` chunks and only picks up what's still missing.
        Small groups mean little work is lost if something crashes on a slow free-tier run."""
        missing = self.store.chunks_missing_embeddings(repo_id, self.client.model)
        total_tokens = sum(estimate_tokens(embedding_text(c)) for c in missing)
        log.info("Embedding %d chunks (~%d tokens) with %s", len(missing), total_tokens, self.client.model)
        start = time.perf_counter()
        for i in range(0, len(missing), save_every):
            part = missing[i : i + save_every]
            vectors = await self.client.embed([embedding_text(c) for c in part], input_type="document")
            self.store.save_embeddings(
                repo_id, self.client.model, [(c.id, to_blob(v)) for c, v in zip(part, vectors)]
            )
            done = i + len(part)
            elapsed = time.perf_counter() - start
            eta = elapsed / done * (len(missing) - done)
            log.info("Embedded %d/%d chunks (%.0fs elapsed, ~%.0fs left)", done, len(missing), elapsed, eta)
        result("embed", repo=repo_id, model=self.client.model, chunks=len(missing), tokens=f"~{total_tokens}",
               note="already embedded" if not missing else None, took=time.perf_counter() - start)
        return len(missing)
