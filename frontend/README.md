# Repo-Pilot frontend

React + TypeScript + Vite + Tailwind CSS v4 + React Router + Lucide icons.
It talks only to the existing FastAPI backend in `../backend` (no mock data).

## Run it

```bash
# 1. Backend (from backend/)
uv run uvicorn main:app --reload          # serves http://127.0.0.1:8000

# 2. Frontend (from frontend/)
npm install
npm run dev                               # http://localhost:5173
```

The backend has no CORS middleware, so the browser never calls it directly: Vite
forwards every `/api/*` request to the backend and drops the `/api` prefix.
Set `BACKEND_URL` in `frontend/.env` if the backend is not on `127.0.0.1:8000`
(see `.env.example`). `npm run build && npm run preview` uses the same proxy.

## What each page uses

| Page | Backend endpoints |
| --- | --- |
| Dashboard | `GET /repos/ingested`, `GET /repos/ingested/{id}/files` (lines, languages) |
| Repositories | `GET /repos/ingested`, `POST /repos/ingest`, `GET /repos?url=` (GitHub preview in the add dialog) |
| Repository details | `GET /repos/ingested/{id}`, `/files`, `/chunks?path=` (file viewer + outline), `/search`, `POST /embed`, `GET /repos?url=` |
| AI Assistant | `GET /repos/ingested`, `GET /repos/ingested/{id}/search?mode=keyword|semantic|hybrid` |
| Settings | `GET /openapi.json` (health + endpoint check), semantic probe via `/search?mode=semantic` |

All calls go through `src/lib/api.ts`, whose types mirror `backend/app/schemas.py`.

## Not supported by the backend (shown honestly in the UI)

- **Chunk totals**: no endpoint returns chunk counts, so the dashboard shows "Not exposed by the API".
- **Embedding provider/model status**: not reported. Settings explains the env vars and offers a semantic-search probe.
- **Raw file content**: no endpoint; the file viewer stitches the file back together from its chunks (exact for every indexed line; all-blank spans show as blank).
- **Generated answers**: the Assistant shows retrieved code with paths, line numbers and scores, not AI-written text.
- **Indexing progress**: `POST /repos/ingest` is one long request, so the UI shows elapsed time and polls the list.
- **Deleting repositories**: no endpoint.
- **Hybrid fallback**: hybrid silently runs keyword-only when a repo has no embeddings; the UI detects this (all hits come only from `keyword`) and says so.

## Layout

```
src/
  lib/          api client + types, formatting, theme, ingest jobs, hooks, file-tree helpers
  components/   UI primitives, layout/sidebar, code view, search results, inspect panel, dialogs
  pages/        Dashboard, Repositories, RepoDetail, Assistant, Settings
```
