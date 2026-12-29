"""Chat completions over plain httpx, using the OpenAI-compatible format.

Groq, Google Gemini, OpenRouter and a local Ollama all accept this same request shape, so switching
free providers is a matter of changing LLM_BASE_URL, LLM_MODEL and LLM_API_KEY in .env.
"""

import asyncio
import logging
from dataclasses import dataclass

import httpx

from app.log_utils import Stopwatch, result

log = logging.getLogger(__name__)


class LLMError(Exception):
    pass


@dataclass
class LLMReply:
    text: str
    model: str
    finish_reason: str | None   # "stop" = finished, "length" = cut off at max_tokens
    input_tokens: int | None
    output_tokens: int | None


class LLMClient:
    def __init__(
        self, api_key: str | None, base_url: str, model: str,
        max_tokens: int = 2000, temperature: float = 0.2,
        max_retries: int = 3, retry_base_delay: float = 2.0, timeout: float = 60.0,
    ):
        self.model = model
        self.max_tokens = max_tokens
        self.temperature = temperature
        self.max_retries = max_retries
        self.retry_base_delay = retry_base_delay
        headers = {"Authorization": f"Bearer {api_key}"} if api_key else {}
        self._client = httpx.AsyncClient(base_url=base_url.rstrip("/"), headers=headers, timeout=timeout)

    async def chat(self, system: str, user: str) -> LLMReply:
        payload = {
            "model": self.model,
            "messages": [{"role": "system", "content": system}, {"role": "user", "content": user}],
            "max_tokens": self.max_tokens,
            "temperature": self.temperature,   # low: we want faithful answers, not creative ones
        }
        watch = Stopwatch()
        for attempt in range(self.max_retries + 1):
            try:
                response = await self._client.post("/chat/completions", json=payload)
            except httpx.HTTPError as e:
                if attempt == self.max_retries:
                    raise LLMError(f"Could not reach the LLM API: {e}") from e
                await self._sleep(attempt, None)
                continue

            # Rate limited or a temporary server problem: wait and try again.
            if response.status_code == 429 or response.status_code >= 500:
                if attempt == self.max_retries:
                    raise LLMError(f"LLM API returned {response.status_code} after {attempt + 1} tries: {response.text[:300]}")
                log.warning("LLM API returned %s, retrying (attempt %d)", response.status_code, attempt + 1)
                await self._sleep(attempt, response.headers.get("retry-after"))
                continue
            if response.status_code == 413:
                # Groq counts prompt + max_tokens against the per-minute limit before running.
                raise LLMError(
                    "Request too large for this API's token limit; lower ASK_TOP_K or LLM_MAX_TOKENS. "
                    f"Details: {response.text[:300]}"
                )
            if response.status_code != 200:
                raise LLMError(f"LLM API returned {response.status_code}: {response.text[:300]}")

            data = response.json()
            choice = data["choices"][0]
            usage = data.get("usage") or {}
            # One line per model call: the numbers to watch against free-tier limits.
            result("llm", model=data.get("model", self.model), tokens_in=usage.get("prompt_tokens"),
                   tokens_out=usage.get("completion_tokens"), max_tokens=self.max_tokens,
                   finish=choice.get("finish_reason"), retries=attempt or None, took=watch.seconds)
            return LLMReply(
                text=(choice["message"].get("content") or "").strip(),
                model=data.get("model", self.model),
                finish_reason=choice.get("finish_reason"),
                input_tokens=usage.get("prompt_tokens"),
                output_tokens=usage.get("completion_tokens"),
            )
        raise LLMError("unreachable")

    async def _sleep(self, attempt: int, retry_after: str | None) -> None:
        try:
            delay = float(retry_after) if retry_after else self.retry_base_delay * 2 ** attempt
        except ValueError:
            delay = self.retry_base_delay * 2 ** attempt
        await asyncio.sleep(min(delay, 60))

    async def close(self) -> None:
        await self._client.aclose()
