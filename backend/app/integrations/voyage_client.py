"""Voyage AI embeddings over plain httpx. Docs: https://docs.voyageai.com/reference/embeddings-api"""

import asyncio
import logging
import time
from collections import deque
from typing import Literal

import httpx

log = logging.getLogger(__name__)

VOYAGE_URL = "https://api.voyageai.com/v1"
MAX_TEXTS_PER_REQUEST = 1000  # Voyage's hard limit per request

InputType = Literal["document", "query"]


class VoyageError(Exception):
    pass


def estimate_tokens(text: str) -> int:
    # Code tokenizes densely (symbols, short names), so assume ~3 characters per token.
    # Overestimating is fine: it only makes batches a bit smaller.
    return len(text) // 3 + 1


def make_batches(texts: list[str], max_tokens: int) -> list[list[str]]:
    """Group texts so each request stays under both Voyage limits: 1000 texts and a token budget."""
    batches, current, current_tokens = [], [], 0
    for text in texts:
        tokens = estimate_tokens(text)
        if current and (current_tokens + tokens > max_tokens or len(current) == MAX_TEXTS_PER_REQUEST):
            batches.append(current)
            current, current_tokens = [], 0
        current.append(text)
        current_tokens += tokens
    if current:
        batches.append(current)
    return batches


class RateLimiter:
    """Client-side pacing: wait BEFORE sending, so we stay under the limits instead of
    hammering the API and collecting 429s. Remembers what was sent in the last `window` seconds."""

    def __init__(self, tokens_per_minute: int, requests_per_minute: int, window: float = 60.0):
        self.tpm = tokens_per_minute
        self.rpm = requests_per_minute
        self.window = window
        self.sent: deque[tuple[float, int]] = deque()  # (time sent, tokens)

    async def wait_for(self, tokens: int) -> None:
        while True:
            now = time.monotonic()
            while self.sent and now - self.sent[0][0] >= self.window:
                self.sent.popleft()  # older than the window: no longer counts
            used = sum(t for _, t in self.sent)
            fits = len(self.sent) < self.rpm and used + tokens <= self.tpm
            if fits or not self.sent:  # (a batch bigger than the whole budget goes alone)
                self.sent.append((now, tokens))
                return
            wait = self.sent[0][0] + self.window - now + 0.1  # until the oldest request expires
            log.info("Pacing: waiting %.0fs to stay under %d tokens/min, %d requests/min",
                     wait, self.tpm, self.rpm)
            await asyncio.sleep(wait)


class VoyageClient:
    def __init__(self, api_key: str, model: str, tokens_per_minute: int, requests_per_minute: int,
                 max_retries: int = 6, retry_base_delay: float = 1.0, timeout: float = 60):
        self.model = model
        # One request may use at most the whole per-minute budget, and Voyage's own
        # per-request maximum for code models is 120K tokens.
        self.batch_tokens = min(tokens_per_minute, 120_000)
        self.limiter = RateLimiter(tokens_per_minute, requests_per_minute)
        self.max_retries = max_retries
        self.retry_base_delay = retry_base_delay
        self._client = httpx.AsyncClient(
            base_url=VOYAGE_URL, headers={"Authorization": f"Bearer {api_key}"}, timeout=timeout
        )

    async def close(self) -> None:
        await self._client.aclose()

    async def embed(self, texts: list[str], input_type: InputType) -> list[list[float]]:
        """One vector per text, same order.

        input_type matters: Voyage embeds chunks as "document" and questions as "query",
        which makes question -> code matching noticeably better than plain embeddings.
        """
        vectors: list[list[float]] = []
        for batch in make_batches(texts, self.batch_tokens):
            vectors.extend(await self._embed_batch(batch, input_type))
        return vectors

    async def _embed_batch(self, batch: list[str], input_type: InputType) -> list[list[float]]:
        body = {"model": self.model, "input": batch, "input_type": input_type}
        tokens = sum(map(estimate_tokens, batch))
        for attempt in range(self.max_retries + 1):
            await self.limiter.wait_for(tokens)
            start = time.perf_counter()
            r = await self._client.post("/embeddings", json=body)
            if r.status_code == 200:
                log.debug("Voyage batch of %d texts (~%d tokens) took %.1fs", len(batch),
                          tokens, time.perf_counter() - start)
                data = sorted(r.json()["data"], key=lambda d: d["index"])  # don't trust the order
                return [d["embedding"] for d in data]

            # 429 = rate limited, 5xx = Voyage having a bad moment: both are worth waiting out.
            retryable = r.status_code == 429 or r.status_code >= 500
            if not retryable or attempt == self.max_retries:
                raise VoyageError(f"Voyage API returned {r.status_code}: {r.text[:200]}")
            # Pacing should prevent most 429s; if one still happens (e.g. our token estimate was
            # low), back off: 1s, 2s, 4s, ... unless Voyage tells us how long to wait.
            delay = float(r.headers.get("retry-after", self.retry_base_delay * 2**attempt))
            log.warning("Voyage returned %d, retry %d/%d in %.0fs", r.status_code, attempt + 1, self.max_retries, delay)
            await asyncio.sleep(min(delay, 60))
        raise AssertionError("unreachable")
