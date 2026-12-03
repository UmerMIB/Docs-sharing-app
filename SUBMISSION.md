# Submission Summary — Ajaia Docs

## Deliverables Checklist

- **Source code:** Included in this repository (`server/`, `client/`, `railway.json`, `Dockerfile`, `AGENTS.md`)
- **README with local setup & run instructions:** [`README.md`](./README.md)
- **Architecture note:** [`docs/ARCHITECTURE.md`](./docs/ARCHITECTURE.md)
- **AI workflow note:** [`docs/AI_WORKFLOW.md`](./docs/AI_WORKFLOW.md) (detailed per-wave log in [`docs/AI_LOG.md`](./docs/AI_LOG.md))
- **Live product URL:** `https://ajaia-docs-production-d85b6f79.up.railway.app`
- **Walkthrough video URL:** `https://www.loom.com/share/73e8a58cc4ae472bb8ae8269d7eb5ac4`
- **Setup notes:** Single-command local dev (`npm run dev`) and containerized Railway deployment (`Dockerfile` + `railway.json`); no extra setup steps required.

## Test Credentials (Seeded Users)

- `alice@ajaia.test` (Owner of welcome document)
- `bob@ajaia.test` (Editor on welcome document)
- `carol@ajaia.test` (Unshared third user)
- **Password:** `[TODO: INSERT CHOSEN SEED_PASSWORD]` _(never committed in source code; configured via `SEED_PASSWORD` during seeding)_

> Note: Hosted as a containerized Node 24 LTS web service on Railway (`railway.json` + `Dockerfile`).

## What Is Working

- Cookie-authenticated login/logout/session persistence (`/api/auth/*`, with password visibility toggle) with rate-limited login and bcrypt password hashing.
- Document creation, listing (**My documents** vs **Shared with me**), renaming, rich-text editing (Tiptap 3: bold, italic, underline, H1–H3, bullet & numbered lists), debounced autosave with status + retry, **optimistic concurrency protection** (`expectedUpdatedAt` -> `409` with inline **Reload latest / Overwrite** resolution), and owner-only deletion.
- Server-side file import for `.txt`, `.md`, and `.docx` (max 2 MB) converted into sanitized HTML documents, plus **Export to Markdown (`.md`)** and print-formatted **Print / PDF**.
- Owner-controlled **role-based sharing** by email (`editor`, `commenter`, or `viewer`), live role updates, and revocation (`404` for unauthorized access, `403` for viewer comment/edit attempts or non-owner share/delete).
- **Document version history** (throttled automatic snapshots + manual checkpoints + one-click restore with `Before restore` backup).
- **Comments & suggestion mode** sidebar (comment threads, text-selection quotes, suggested replacements with one-click **Accept** for editors/owners, resolve/reopen, and delete).
- Automated integration test suite (`npm test`, 10/10 passing) and production single-service build (`npm run build`).

## What Is Intentionally Excluded (Scope Cuts)

- Real-time CRDT character streaming / WebSockets / live presence cursors (intentionally deprioritized to avoid stateful socket complexity on single-instance free hosting; replaced with stateless HTTP `409` conflict detection).
- User sign-up, password reset, binary file attachments, dark mode, and i18n.

## What I Would Build Next

1. Real-time multi-cursor editing and presence indicators using Yjs CRDTs over WebSockets.
2. Inline ProseMirror decorations highlighting active comments/suggestions directly inside the editor text.
3. Server-side `.docx` export alongside Markdown and print PDF.
