"""Logging setup and a tiny timer for "how long did this step take?" questions."""

import logging
import time
from contextlib import contextmanager


def setup_logging(level: str) -> None:
    # Uvicorn configures only its own loggers; our "app.*" loggers need a root handler.
    logging.basicConfig(
        level=level.upper(),
        format="%(asctime)s %(levelname)-7s %(name)s: %(message)s",
        datefmt="%H:%M:%S",
    )
    logging.getLogger("httpx").setLevel(logging.WARNING)  # it logs every request at INFO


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
