"""All SQL lives here. Services call these methods and never write SQL themselves."""

import json
import sqlite3
import threading
from contextlib import closing
from dataclasses import dataclass

import numpy as np

from app.chunking import Chunk
from app.code_map import ImportEdge
from app.db import connect
from app.search_terms import expand_for_index
from app.vectors import from_blob
from app.schemas import ChunkRecord, FileRecord, RepoRecord


def fts_row(chunk_id: int, path: str, symbol: str | None, content: str) -> tuple:
    """What goes into chunks_fts for one chunk: original text plus split identifiers."""
    return (
        chunk_id,
        f"{path} {expand_for_index(path)}",
        f"{symbol or ''} {expand_for_index(symbol or '')}",
        f"{content}\n{expand_for_index(content)}",
    )


FTS_INSERT = "INSERT INTO chunks_fts (rowid, path, symbol, body) VALUES (?, ?, ?, ?)"


@dataclass
class FileInfo:
    path: str
    language: str | None
    size_bytes: int
    line_count: int


class RepoStore:
    def __init__(self, db_path: str):
        self.db_path = db_path
        # (repo_id, model) -> (chunk ids, matrix). A commit's chunks never change, so the only
        # time this goes stale is when we add embeddings, and save_embeddings clears it then.
        self._vector_cache: dict[tuple[int, str], tuple[np.ndarray, np.ndarray]] = {}
        self._cache_lock = threading.Lock()

    def _conn(self) -> sqlite3.Connection:
        # One short-lived connection per call: simple, and safe to use from any thread.
        # `closing` closes it; `with conn` commits on success or rolls back on error.
        return connect(self.db_path)

    # ---- repos -------------------------------------------------------------

    def get_repo(self, repo_id: int) -> RepoRecord | None:
        with closing(self._conn()) as conn:
            row = conn.execute("SELECT * FROM repos WHERE id = ?", (repo_id,)).fetchone()
        return RepoRecord(**row) if row else None

    def find_repo(self, owner: str, name: str, sha: str) -> RepoRecord | None:
        with closing(self._conn()) as conn:
            row = conn.execute(
                "SELECT * FROM repos WHERE owner = ? AND name = ? AND sha = ?", (owner, name, sha)
            ).fetchone()
        return RepoRecord(**row) if row else None

    def get_local_path(self, repo_id: int) -> str | None:
        with closing(self._conn()) as conn:
            row = conn.execute("SELECT local_path FROM repos WHERE id = ?", (repo_id,)).fetchone()
        return row["local_path"] if row else None

    def list_repos(self) -> list[RepoRecord]:
        with closing(self._conn()) as conn:
            rows = conn.execute("SELECT * FROM repos ORDER BY updated_at DESC, id DESC").fetchall()
        return [RepoRecord(**r) for r in rows]

    def start_ingest(self, owner: str, name: str, url: str, ref: str, sha: str, local_path: str) -> int:
        """Create the row (or reset a failed one) with status 'ingesting'. Returns its id."""
        with closing(self._conn()) as conn, conn:
            conn.execute(
                """
                INSERT INTO repos (owner, name, url, ref, sha, status, local_path)
                VALUES (?, ?, ?, ?, ?, 'ingesting', ?)
                ON CONFLICT (owner, name, sha) DO UPDATE SET
                    status = 'ingesting', error = NULL, ref = excluded.ref,
                    updated_at = datetime('now')
                """,
                (owner, name, url, ref, sha, local_path),
            )
            row = conn.execute(
                "SELECT id FROM repos WHERE owner = ? AND name = ? AND sha = ?", (owner, name, sha)
            ).fetchone()
        return row["id"]

    def finish_ingest(self, repo_id: int, files: list[FileInfo], chunks: dict[str, list[Chunk]]) -> None:
        """Save files + chunks and mark the repo ready, in ONE transaction: all or nothing."""
        with closing(self._conn()) as conn, conn:
            conn.execute("DELETE FROM files WHERE repo_id = ?", (repo_id,))  # cascades to chunks
            for f in files:
                cur = conn.execute(
                    "INSERT INTO files (repo_id, path, language, size_bytes, line_count) VALUES (?, ?, ?, ?, ?)",
                    (repo_id, f.path, f.language, f.size_bytes, f.line_count),
                )
                file_id = cur.lastrowid  # we need it to link this file's chunks
                for c in chunks.get(f.path, []):
                    cur = conn.execute(
                        "INSERT INTO chunks (repo_id, file_id, path, start_line, end_line, kind, symbol, content)"
                        " VALUES (?, ?, ?, ?, ?, ?, ?, ?)",
                        (repo_id, file_id, f.path, c.start_line, c.end_line, c.kind, c.symbol, c.content),
                    )
                    # Same transaction: a chunk is never stored without being searchable.
                    conn.execute(FTS_INSERT, fts_row(cur.lastrowid, f.path, c.symbol, c.content))
            conn.execute(
                "UPDATE repos SET status = 'ready', file_count = ?, updated_at = datetime('now') WHERE id = ?",
                (len(files), repo_id),
            )

    def fail_ingest(self, repo_id: int, error: str) -> None:
        with closing(self._conn()) as conn, conn:
            conn.execute(
                "UPDATE repos SET status = 'failed', error = ?, updated_at = datetime('now') WHERE id = ?",
                (error, repo_id),
            )

    def fail_interrupted_ingests(self) -> int:
        """At startup, nothing can still be running: an 'ingesting' row means the server died mid-way."""
        with closing(self._conn()) as conn, conn:
            cur = conn.execute(
                "UPDATE repos SET status = 'failed', error = 'Interrupted by server restart', "
                "updated_at = datetime('now') WHERE status = 'ingesting'"
            )
        return cur.rowcount

    # ---- files -------------------------------------------------------------

    def list_files(self, repo_id: int, language: str | None = None) -> list[FileRecord]:
        sql = "SELECT path, language, size_bytes, line_count FROM files WHERE repo_id = ?"
        params: list = [repo_id]
        if language:
            sql += " AND language = ?"
            params.append(language)
        with closing(self._conn()) as conn:
            rows = conn.execute(sql + " ORDER BY path", params).fetchall()
        return [FileRecord(**r) for r in rows]

    # ---- chunks ------------------------------------------------------------

    def list_chunks(self, repo_id: int, path: str | None = None, limit: int = 100) -> list[ChunkRecord]:
        sql = "SELECT id, path, start_line, end_line, kind, symbol, content FROM chunks WHERE repo_id = ?"
        params: list = [repo_id]
        if path:
            sql += " AND path = ?"
            params.append(path)
        sql += " ORDER BY path, start_line LIMIT ?"
        params.append(limit)
        with closing(self._conn()) as conn:
            rows = conn.execute(sql, params).fetchall()
        return [ChunkRecord(**r) for r in rows]

    # ---- search ------------------------------------------------------------

    def backfill_search_index(self) -> int:
        """Index chunks stored before the search index existed. Cheap no-op when up to date."""
        with closing(self._conn()) as conn, conn:
            rows = conn.execute(
                "SELECT id, path, symbol, content FROM chunks"
                " WHERE id NOT IN (SELECT rowid FROM chunks_fts)"
            ).fetchall()
            conn.executemany(FTS_INSERT, [fts_row(r["id"], r["path"], r["symbol"], r["content"]) for r in rows])
        return len(rows)

    def search_chunks(self, repo_id: int, match_query: str, limit: int) -> list[tuple[ChunkRecord, float]]:
        # bm25() weights per column (path, symbol, body): a hit in a function's name counts
        # much more than a hit somewhere in its body. bm25 is "lower is better", so we negate it.
        sql = """
            SELECT c.id, c.path, c.start_line, c.end_line, c.kind, c.symbol, c.content,
                   -bm25(chunks_fts, 3.0, 5.0, 1.0) AS score
            FROM chunks_fts
            JOIN chunks c ON c.id = chunks_fts.rowid
            WHERE chunks_fts MATCH ? AND c.repo_id = ?
            ORDER BY score DESC
            LIMIT ?
        """
        with closing(self._conn()) as conn:
            rows = conn.execute(sql, (match_query, repo_id, limit)).fetchall()
        return [(ChunkRecord(**{k: r[k] for k in r.keys() if k != "score"}), r["score"]) for r in rows]

    def get_chunks(self, chunk_ids: list[int]) -> dict[int, ChunkRecord]:
        if not chunk_ids:
            return {}
        marks = ",".join("?" * len(chunk_ids))
        with closing(self._conn()) as conn:
            rows = conn.execute(
                f"SELECT id, path, start_line, end_line, kind, symbol, content FROM chunks WHERE id IN ({marks})",
                chunk_ids,
            ).fetchall()
        return {r["id"]: ChunkRecord(**r) for r in rows}

    # ---- embeddings --------------------------------------------------------

    def chunks_missing_embeddings(self, repo_id: int, model: str) -> list[ChunkRecord]:
        with closing(self._conn()) as conn:
            rows = conn.execute(
                """
                SELECT id, path, start_line, end_line, kind, symbol, content FROM chunks
                WHERE repo_id = ?
                  AND id NOT IN (SELECT chunk_id FROM chunk_embeddings WHERE repo_id = ? AND model = ?)
                ORDER BY id
                """,
                (repo_id, repo_id, model),
            ).fetchall()
        return [ChunkRecord(**r) for r in rows]

    def save_embeddings(self, repo_id: int, model: str, rows: list[tuple[int, bytes]]) -> None:
        with closing(self._conn()) as conn, conn:
            conn.executemany(
                "INSERT OR REPLACE INTO chunk_embeddings (chunk_id, repo_id, model, vector) VALUES (?, ?, ?, ?)",
                [(chunk_id, repo_id, model, blob) for chunk_id, blob in rows],
            )
        with self._cache_lock:
            self._vector_cache.pop((repo_id, model), None)

    def load_embeddings(self, repo_id: int, model: str) -> tuple[np.ndarray, np.ndarray]:
        """All of a repo's vectors as one matrix (one row per chunk) plus the matching chunk ids."""
        key = (repo_id, model)
        with self._cache_lock:
            if key in self._vector_cache:
                return self._vector_cache[key]
        with closing(self._conn()) as conn:
            rows = conn.execute(
                "SELECT chunk_id, vector FROM chunk_embeddings WHERE repo_id = ? AND model = ? ORDER BY chunk_id",
                (repo_id, model),
            ).fetchall()
        ids = np.array([r["chunk_id"] for r in rows], dtype=np.int64)
        matrix = np.vstack([from_blob(r["vector"]) for r in rows]) if rows else np.zeros((0, 0), np.float32)
        with self._cache_lock:
            self._vector_cache[key] = (ids, matrix)
        return ids, matrix

    # ---- import graph (feature 7) --------------------------------------------

    def has_import_graph(self, repo_id: int) -> bool:
        with closing(self._conn()) as conn:
            return conn.execute("SELECT 1 FROM import_graphs WHERE repo_id = ?", (repo_id,)).fetchone() is not None

    def save_import_graph(self, repo_id: int, edges: list[ImportEdge]) -> None:
        """Replace the repo's graph and mark it built, in one transaction."""
        with closing(self._conn()) as conn, conn:
            conn.execute("DELETE FROM imports WHERE repo_id = ?", (repo_id,))
            conn.executemany(
                "INSERT INTO imports (repo_id, src_path, dst_path, module, names, module_ref, line)"
                " VALUES (?, ?, ?, ?, ?, ?, ?)",
                [(repo_id, e.src_path, e.dst_path, e.module, json.dumps(e.names), e.module_ref, e.line)
                 for e in edges],
            )
            conn.execute(
                "INSERT OR REPLACE INTO import_graphs (repo_id, edge_count) VALUES (?, ?)", (repo_id, len(edges))
            )

    def list_imports(self, repo_id: int, src_path: str | None = None, dst_path: str | None = None) -> list[ImportEdge]:
        """Edges of the graph, optionally only those from one file or into one file."""
        sql, args = "SELECT * FROM imports WHERE repo_id = ?", [repo_id]
        if src_path is not None:
            sql += " AND src_path = ?"
            args.append(src_path)
        if dst_path is not None:
            sql += " AND dst_path = ?"
            args.append(dst_path)
        with closing(self._conn()) as conn:
            rows = conn.execute(sql + " ORDER BY src_path, line", args).fetchall()
        return [
            ImportEdge(r["src_path"], r["dst_path"], r["module"], json.loads(r["names"]), r["module_ref"], r["line"])
            for r in rows
        ]

    # ---- tours (feature 8) ----------------------------------------------------

    def get_tour(self, repo_id: int, max_stops: int) -> str | None:
        with closing(self._conn()) as conn:
            row = conn.execute(
                "SELECT body FROM tours WHERE repo_id = ? AND max_stops = ?", (repo_id, max_stops)
            ).fetchone()
        return row["body"] if row else None

    def save_tour(self, repo_id: int, max_stops: int, body: str) -> None:
        with closing(self._conn()) as conn, conn:
            conn.execute(
                "INSERT OR REPLACE INTO tours (repo_id, max_stops, body) VALUES (?, ?, ?)",
                (repo_id, max_stops, body),
            )

    # ---- versions (feature 9) -------------------------------------------------

    def list_versions(self, owner: str, name: str) -> list[RepoRecord]:
        """Every ready snapshot of one GitHub repo, newest first."""
        with closing(self._conn()) as conn:
            rows = conn.execute(
                "SELECT * FROM repos WHERE owner = ? AND name = ? AND status = 'ready'"
                " ORDER BY created_at DESC, id DESC",
                (owner, name),
            ).fetchall()
        return [RepoRecord(**r) for r in rows]
