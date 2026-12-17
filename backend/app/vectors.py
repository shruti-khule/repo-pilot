"""Small numpy helpers: store vectors as bytes in SQLite, rank by cosine similarity."""

import numpy as np


def to_blob(vector: list[float]) -> bytes:
    v = np.asarray(vector, dtype=np.float32)
    v /= np.linalg.norm(v) or 1.0  # normalise once here, so cosine later is just a dot product
    return v.tobytes()


def from_blob(blob: bytes) -> np.ndarray:
    return np.frombuffer(blob, dtype=np.float32)


def top_k(query: list[float], matrix: np.ndarray, k: int) -> list[tuple[int, float]]:
    """(row index, cosine similarity) of the k rows of `matrix` most similar to `query`."""
    if matrix.shape[0] == 0:
        return []
    q = from_blob(to_blob(query))
    scores = matrix @ q                       # one dot product per chunk, all at once
    k = min(k, len(scores))
    idx = np.argpartition(-scores, k - 1)[:k]  # the k best, unordered (faster than a full sort)
    idx = idx[np.argsort(-scores[idx])]        # now order just those k
    return [(int(i), float(scores[i])) for i in idx]


def reciprocal_rank_fusion(rankings: list[list[int]], k: int = 60) -> list[tuple[int, float]]:
    """Merge several ranked lists of ids into one.

    Each list gives an id 1 / (k + rank) points. Scores from BM25 and cosine are on totally
    different scales, but ranks are comparable, so we only use ranks. k=60 is the usual default:
    it stops the #1 spot of a single list from dominating everything.
    """
    scores: dict[int, float] = {}
    for ranking in rankings:
        for rank, item in enumerate(ranking, start=1):
            scores[item] = scores.get(item, 0.0) + 1.0 / (k + rank)
    return sorted(scores.items(), key=lambda x: x[1], reverse=True)
