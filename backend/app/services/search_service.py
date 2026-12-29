import asyncio
import logging
from typing import Literal

from app.integrations.voyage_client import VoyageClient
from app.log_utils import Stopwatch, result
from app.schemas import ChunkRecord, SearchHit
from app.search_terms import build_match_query
from app.store import RepoStore
from app.vectors import reciprocal_rank_fusion, top_k

SearchMode = Literal["keyword", "semantic", "hybrid"]


class RepoNotFound(Exception):
    pass


class RepoNotReady(Exception):
    pass


class SemanticUnavailable(Exception):
    pass


class SearchService:
    def __init__(self, store: RepoStore, embedder: VoyageClient | None):
        self.store = store
        self.embedder = embedder

    async def search(self, repo_id: int, question: str, limit: int = 10, mode: SearchMode = "hybrid",
                     log_step: str | None = "search") -> list[SearchHit]:
        """log_step: the RESULT line's name ("search"), or None when a caller such as Ask
        logs its own line."""
        watch = Stopwatch()
        hits, used = await self._run(repo_id, question, limit, mode)
        if log_step:
            result(log_step, repo=repo_id, mode=used if used == mode else f"{mode}->{used}", q=question,
                   hits=len(hits), top=[f"{h.path}:{h.start_line}-{h.end_line}" for h in hits[:3]],
                   took=watch.seconds)
        return hits

    async def _run(self, repo_id: int, question: str, limit: int, mode: SearchMode) -> tuple[list[SearchHit], str]:
        repo = self.store.get_repo(repo_id)
        if repo is None:
            raise RepoNotFound(f"No ingested repo with id {repo_id}")
        if repo.status != "ready":
            raise RepoNotReady(f"Repo is {repo.status}, not ready")

        if mode == "keyword":
            return await asyncio.to_thread(self._keyword, repo_id, question, limit), "keyword"

        semantic_ready = self.embedder is not None and await asyncio.to_thread(self._has_vectors, repo_id)
        if mode == "semantic":
            if not semantic_ready:
                raise SemanticUnavailable("No embeddings for this repo: set VOYAGE_API_KEY and call /embed")
            return await self._semantic(repo_id, question, limit), "semantic"

        # hybrid: fall back to keyword-only when there are no vectors to search
        if not semantic_ready:
            return await asyncio.to_thread(self._keyword, repo_id, question, limit), "keyword"
        return await self._hybrid(repo_id, question, limit), "hybrid"

    # ---- the three strategies ------------------------------------------------

    def _keyword(self, repo_id: int, question: str, limit: int) -> list[SearchHit]:
        match_query = build_match_query(question)
        if match_query is None:  # e.g. the question was only stopwords or punctuation
            return []
        return [
            SearchHit(**chunk.model_dump(), score=score, sources=["keyword"])
            for chunk, score in self.store.search_chunks(repo_id, match_query, limit)
        ]

    async def _semantic_ranked(self, repo_id: int, question: str, limit: int) -> list[tuple[int, float]]:
        """(chunk_id, cosine similarity), best first."""
        [query_vector] = await self.embedder.embed([question], input_type="query")
        ids, matrix = await asyncio.to_thread(self.store.load_embeddings, repo_id, self.embedder.model)
        return [(int(ids[row]), sim) for row, sim in top_k(query_vector, matrix, limit)]

    async def _semantic(self, repo_id: int, question: str, limit: int) -> list[SearchHit]:
        ranked = await self._semantic_ranked(repo_id, question, limit)
        chunks = self.store.get_chunks([cid for cid, _ in ranked])
        return [self._hit(chunks[cid], sim, ["semantic"]) for cid, sim in ranked]

    async def _hybrid(self, repo_id: int, question: str, limit: int) -> list[SearchHit]:
        # Ask each search for more than we need: a chunk ranked #15 by both can beat
        # one ranked #3 by only one of them.
        pool = limit * 3
        keyword = await asyncio.to_thread(self._keyword, repo_id, question, pool)
        semantic = await self._semantic_ranked(repo_id, question, pool)

        keyword_ids = [h.id for h in keyword]
        semantic_ids = [cid for cid, _ in semantic]
        fused = reciprocal_rank_fusion([keyword_ids, semantic_ids])[:limit]

        chunks = self.store.get_chunks([cid for cid, _ in fused])
        hits = []
        for cid, score in fused:
            sources = [name for name, ids in (("keyword", keyword_ids), ("semantic", semantic_ids)) if cid in ids]
            hits.append(self._hit(chunks[cid], score, sources))
        return hits

    # ---- helpers ---------------------------------------------------------------

    def _has_vectors(self, repo_id: int) -> bool:
        ids, _ = self.store.load_embeddings(repo_id, self.embedder.model)
        return len(ids) > 0

    @staticmethod
    def _hit(chunk: ChunkRecord, score: float, sources: list[str]) -> SearchHit:
        return SearchHit(**chunk.model_dump(), score=score, sources=sources)
