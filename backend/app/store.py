"""All SQL lives here. Services call these methods and never write SQL themselves."""

import sqlite3
from contextlib import closing
from dataclasses import dataclass

from app.chunking import Chunk
from app.db import connect
from app.search_terms import expand_for_index
from app.schemas import ChunkRecord, FileRecord, RepoRecord, SearchHit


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
        sql = "SELECT path, start_line, end_line, kind, symbol, content FROM chunks WHERE repo_id = ?"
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

    def search_chunks(self, repo_id: int, match_query: str, limit: int) -> list[SearchHit]:
        # bm25() weights per column (path, symbol, body): a hit in a function's name counts
        # much more than a hit somewhere in its body. bm25 is "lower is better", so we negate it.
        sql = """
            SELECT c.path, c.start_line, c.end_line, c.kind, c.symbol, c.content,
                   -bm25(chunks_fts, 3.0, 5.0, 1.0) AS score
            FROM chunks_fts
            JOIN chunks c ON c.id = chunks_fts.rowid
            WHERE chunks_fts MATCH ? AND c.repo_id = ?
            ORDER BY score DESC
            LIMIT ?
        """
        with closing(self._conn()) as conn:
            rows = conn.execute(sql, (match_query, repo_id, limit)).fetchall()
        return [SearchHit(**r) for r in rows]
