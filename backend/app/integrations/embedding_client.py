"""Calls an OpenAI-compatible /embeddings endpoint with plain httpx.

The same request shape works for OpenAI, Voyage AI and a local Ollama server, so switching
provider is just EMBEDDING_BASE_URL + EMBEDDING_MODEL + EMBEDDING_API_KEY in .env.
"""

import httpx


class EmbeddingError(Exception):
    pass


class EmbeddingClient:
    def __init__(self, base_url: str, model: str, api_key: str | None, batch_size: int = 64, timeout: float = 60):
        headers = {"Authorization": f"Bearer {api_key}"} if api_key else {}
        self.model = model
        self.batch_size = batch_size
        self._client = httpx.AsyncClient(base_url=base_url, headers=headers, timeout=timeout)

    async def close(self) -> None:
        await self._client.aclose()

    async def embed(self, texts: list[str]) -> list[list[float]]:
        """One vector per text, in the same order. Sends texts in batches to stay under API limits."""
        vectors: list[list[float]] = []
        for i in range(0, len(texts), self.batch_size):
            batch = texts[i : i + self.batch_size]
            r = await self._client.post("/embeddings", json={"model": self.model, "input": batch})
            if r.status_code != 200:
                raise EmbeddingError(f"Embedding API returned {r.status_code}: {r.text[:200]}")
            data = sorted(r.json()["data"], key=lambda d: d["index"])  # don't trust the order
            vectors.extend(d["embedding"] for d in data)
        return vectors
