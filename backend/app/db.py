"""SQLite setup: the schema and how to open a connection. Only the standard library."""

import sqlite3
from pathlib import Path

SCHEMA = """
CREATE TABLE IF NOT EXISTS repos (
    id          INTEGER PRIMARY KEY,
    owner       TEXT NOT NULL,
    name        TEXT NOT NULL,
    url         TEXT NOT NULL,
    ref         TEXT NOT NULL,            -- what the user asked for: branch, tag or sha
    sha         TEXT NOT NULL,            -- the exact commit it resolved to
    status      TEXT NOT NULL CHECK (status IN ('ingesting', 'ready', 'failed')),
    error       TEXT,
    local_path  TEXT NOT NULL,
    file_count  INTEGER NOT NULL DEFAULT 0,
    created_at  TEXT NOT NULL DEFAULT (datetime('now')),
    updated_at  TEXT NOT NULL DEFAULT (datetime('now')),
    UNIQUE (owner, name, sha)
);

CREATE TABLE IF NOT EXISTS files (
    id          INTEGER PRIMARY KEY,
    repo_id     INTEGER NOT NULL REFERENCES repos(id) ON DELETE CASCADE,
    path        TEXT NOT NULL,            -- relative to the repo root, e.g. "app/main.py"
    language    TEXT,
    size_bytes  INTEGER NOT NULL,
    line_count  INTEGER NOT NULL,
    UNIQUE (repo_id, path)
);

CREATE TABLE IF NOT EXISTS chunks (
    id          INTEGER PRIMARY KEY,
    repo_id     INTEGER NOT NULL REFERENCES repos(id) ON DELETE CASCADE,
    file_id     INTEGER NOT NULL REFERENCES files(id) ON DELETE CASCADE,
    path        TEXT NOT NULL,            -- copied from files.path so citations need no join
    start_line  INTEGER NOT NULL,         -- 1-based, inclusive
    end_line    INTEGER NOT NULL,         -- 1-based, inclusive
    kind        TEXT NOT NULL,            -- window | module | function | class
    symbol      TEXT,                     -- e.g. "RepoService.ingest"
    content     TEXT NOT NULL
);

CREATE INDEX IF NOT EXISTS idx_chunks_repo_path ON chunks (repo_id, path, start_line);

-- Full-text index over chunks. Its rowid is the chunk's id, so results join straight back.
-- tokenchars '_' keeps snake_case identifiers as ONE token (parse_repo_url), and the
-- expanded parts we add in Python (parse, repo, url) make plain-word questions match too.
CREATE VIRTUAL TABLE IF NOT EXISTS chunks_fts USING fts5(
    path, symbol, body,
    tokenize = "porter unicode61 tokenchars '_'"
);

-- One vector per chunk per model. Stored as raw float32 bytes (see app/vectors.py).
-- `model` matters: vectors from different models can't be compared with each other.
CREATE TABLE IF NOT EXISTS chunk_embeddings (
    chunk_id    INTEGER NOT NULL REFERENCES chunks(id) ON DELETE CASCADE,
    repo_id     INTEGER NOT NULL,
    model       TEXT NOT NULL,
    vector      BLOB NOT NULL,
    PRIMARY KEY (chunk_id, model)
);

CREATE INDEX IF NOT EXISTS idx_embeddings_repo_model ON chunk_embeddings (repo_id, model);

-- Python import graph (feature 7). One row per import statement target.
-- dst_path is NULL for stdlib / third-party modules; `module` still says which one.
CREATE TABLE IF NOT EXISTS imports (
    id          INTEGER PRIMARY KEY,
    repo_id     INTEGER NOT NULL REFERENCES repos(id) ON DELETE CASCADE,
    src_path    TEXT NOT NULL,            -- file containing the import
    dst_path    TEXT,                     -- repo file it imports, if any
    module      TEXT NOT NULL,
    names       TEXT NOT NULL,            -- JSON {"name": "local name"} for `from m import name`
    module_ref  TEXT,                     -- local name of the whole module, e.g. "np"
    line        INTEGER NOT NULL
);

CREATE INDEX IF NOT EXISTS idx_imports_src ON imports (repo_id, src_path);
CREATE INDEX IF NOT EXISTS idx_imports_dst ON imports (repo_id, dst_path);

-- Marks a repo whose graph has been built, so a repo with no imports isn't rebuilt every time.
CREATE TABLE IF NOT EXISTS import_graphs (
    repo_id     INTEGER PRIMARY KEY REFERENCES repos(id) ON DELETE CASCADE,
    edge_count  INTEGER NOT NULL,
    built_at    TEXT NOT NULL DEFAULT (datetime('now'))
);

-- Generated guided tours (feature 8). Cached because each one costs an LLM call.
CREATE TABLE IF NOT EXISTS tours (
    repo_id     INTEGER NOT NULL REFERENCES repos(id) ON DELETE CASCADE,
    max_stops   INTEGER NOT NULL,
    body        TEXT NOT NULL,            -- the Tour response as JSON
    created_at  TEXT NOT NULL DEFAULT (datetime('now')),
    PRIMARY KEY (repo_id, max_stops)
);

-- When a chunk is deleted (also via ON DELETE CASCADE), drop it from the index too.
CREATE TRIGGER IF NOT EXISTS chunks_fts_delete AFTER DELETE ON chunks BEGIN
    DELETE FROM chunks_fts WHERE rowid = old.id;
END;
"""


def connect(db_path: str) -> sqlite3.Connection:
    conn = sqlite3.connect(db_path)
    conn.row_factory = sqlite3.Row             # rows behave like dicts: row["sha"]
    conn.execute("PRAGMA foreign_keys = ON")   # SQLite leaves this off by default!
    return conn


def init_db(db_path: str) -> None:
    Path(db_path).parent.mkdir(parents=True, exist_ok=True)
    with connect(db_path) as conn:
        conn.executescript(SCHEMA)
