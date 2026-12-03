# Submission Summary — Ajaia Docs

## Deliverables Checklist
- **Source code:** Included in this repository (`server/`, `client/`, `railway.json`, `Dockerfile`, `AGENTS.md`)
- **README with local setup & run instructions:** [`README.md`](./README.md)
- **Architecture note:** [`docs/ARCHITECTURE.md`](./docs/ARCHITECTURE.md)
- **AI workflow note:** [`docs/AI_WORKFLOW.md`](./docs/AI_WORKFLOW.md) (detailed per-wave log in [`docs/AI_LOG.md`](./docs/AI_LOG.md))
- **Live product URL:** `[TODO: INSERT RAILWAY LIVE URL]`
- **Walkthrough video URL:** `[TODO: INSERT UNLISTED LOOM / YOUTUBE URL]`
- **Screenshots / Demo GIF:** `[TODO: ADD IF NEEDED OR NOTE SINGLE-COMMAND SETUP]`

## Test Credentials (Seeded Users)
- `alice@ajaia.test` (Owner of welcome document)
- `bob@ajaia.test` (Editor on welcome document)
- `carol@ajaia.test` (Unshared third user)
- **Password:** `[TODO: INSERT CHOSEN SEED_PASSWORD]` *(never committed in source code; configured via `SEED_PASSWORD` during seeding)*

> Note: Hosted as a containerized Node 24 LTS web service on Railway (`railway.json` + `Dockerfile`).

## What Is Working
- Cookie-authenticated login/logout/session persistence (`/api/auth/*`) with rate-limited login and bcrypt password hashing.
- Document creation, listing (**My documents** vs **Shared with me**), renaming, rich-text editing (Tiptap 3: bold, italic, underline, H1–H3, bullet & numbered lists), debounced autosave with status + retry, **optimistic concurrency protection** (`expectedUpdatedAt` -> `409` with inline **Reload latest / Overwrite** resolution), and owner-only deletion.
- Server-side file import for `.txt`, `.md`, and `.docx` (max 2 MB) converted into sanitized HTML documents.
- Owner-controlled **role-based sharing** by email (stretch enhancement): grant `editor` or `viewer` access, toggle collaborator roles live, or revoke access; viewers get a read-only editor UI and `403` on write attempts, unauthorized users get `404`, and non-owners get `403` on share/delete.
- Automated integration test suite (`npm test`, 7/7 passing) and production single-service build (`npm run build`).

## What Is Intentionally Excluded (Scope Cuts)
- Real-time CRDT character streaming / WebSockets / live presence cursors (concurrent saves are protected via stateless HTTP optimistic concurrency instead).
- Comments, suggestion mode, version history, export, binary file storage, and user sign-up.

## What I Would Build Next (With Another 2–4 Hours)
1. Real-time multi-cursor editing and presence indicators using Yjs CRDTs over WebSockets.
2. Periodic document version snapshots with diff preview and one-click restore.
3. Export to Markdown / `.docx`.
