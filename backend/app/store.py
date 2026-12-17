"""All SQL lives here. Services call these methods and never write SQL themselves."""

import sqlite3
from contextlib import closing
from dataclasses import dataclass

from app.chunking import Chunk
from app.db import connect
from app.schemas import ChunkRecord, FileRecord, RepoRecord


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
                conn.executemany(
                    "INSERT INTO chunks (repo_id, file_id, path, start_line, end_line, kind, symbol, content)"
                    " VALUES (?, ?, ?, ?, ?, ?, ?, ?)",
                    [(repo_id, file_id, f.path, c.start_line, c.end_line, c.kind, c.symbol, c.content)
                     for c in chunks.get(f.path, [])],
                )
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
