"""Logging setup, a tiny timer, and one-line RESULT records for every pipeline step.

Each step (ingest, embed, search, ask, map, impact, tour, compare) ends with one line such as

    RESULT search   repo=3 mode=hybrid q="basic auth header" hits=10 top=src/requests/auth.py:70-90,... took=0.4s

The line holds what you need for docs/TEST_RESULTS.md, so you can copy it instead of reading the
UI. RESULT lines go to the console, to LOG_FILE with everything else, and on their own to RESULTS_FILE.
"""

import json
import logging
import time
from contextlib import contextmanager
from pathlib import Path

RESULTS = logging.getLogger("repo_pilot.results")
FORMAT = "%(asctime)s %(levelname)-7s %(name)s: %(message)s"


def setup_logging(level: str, log_file: str | None = None, results_file: str | None = None) -> None:
    # Uvicorn configures only its own loggers; our "app.*" loggers need a root handler.
    handlers: list[logging.Handler] = [logging.StreamHandler()]
    if log_file:
        Path(log_file).parent.mkdir(parents=True, exist_ok=True)
        handlers.append(logging.FileHandler(log_file, encoding="utf-8"))
    logging.basicConfig(level=level.upper(), format=FORMAT, datefmt="%H:%M:%S", handlers=handlers, force=True)
    logging.getLogger("httpx").setLevel(logging.WARNING)  # it logs every request at INFO

    RESULTS.setLevel(logging.INFO)  # results show even with LOG_LEVEL=WARNING
    if results_file:
        Path(results_file).parent.mkdir(parents=True, exist_ok=True)
        handler = logging.FileHandler(results_file, encoding="utf-8")
        handler.setFormatter(logging.Formatter("%(asctime)s %(message)s", datefmt="%Y-%m-%d %H:%M:%S"))
        RESULTS.addHandler(handler)


@contextmanager
def timed(log: logging.Logger, step: str):
    """with timed(log, "download"): ...   ->   logs "download took 3.2s" (or that it failed)."""
    start = time.perf_counter()
    try:
        yield
    except Exception:
        log.warning("%s failed after %.1fs", step, time.perf_counter() - start)
        raise
    log.info("%s took %.1fs", step, time.perf_counter() - start)


class Stopwatch:
    def __init__(self):
        self.start = time.perf_counter()

    @property
    def seconds(self) -> float:
        return time.perf_counter() - self.start


def _value(v) -> str:
    if isinstance(v, bool):
        return "yes" if v else "no"
    if isinstance(v, (list, tuple, set)):
        v = ",".join(str(x) for x in v) or "-"
    if isinstance(v, dict):
        v = ",".join(f"{k}:{n}" for k, n in v.items()) or "-"
    v = str(v)
    if len(v) > 300:
        v = v[:297] + "..."
    return json.dumps(v) if (" " in v or not v) else v


def result(step: str, took: float | None = None, **fields) -> None:
    """Log one RESULT line. None values are left out; lists become comma-separated."""
    parts = [f"{k}={_value(v)}" for k, v in fields.items() if v is not None]
    if took is not None:
        parts.append(f"took={took:.1f}s")
    RESULTS.info("RESULT %-8s %s", step, " ".join(parts))


def cite_files(sources, numbers) -> list[str]:
    """Paths of the snippets an answer cited, in citation order, without repeats."""
    seen: dict[str, None] = {}
    for n in numbers:
        if 1 <= n <= len(sources):
            seen.setdefault(f"{sources[n - 1].path}:{sources[n - 1].start_line}", None)
    return list(seen)
