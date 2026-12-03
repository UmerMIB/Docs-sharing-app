# Architecture Note — Ajaia Docs

## 1. High-Level Architecture

Ajaia Docs is packaged as a **single-origin web service**:

```text
Browser (React 19 + Tiptap 3 + React Router 8)
   │  same-origin HTTP + httpOnly JWT cookie (/api/*)
   ▼
Express 5 Server (Node 24 LTS)
   ├── Serves Vite-built client/dist in production (+ SPA fallback /{*splat})
   ├── Auth & Rate-Limiting (/api/auth/*)
   ├── Document CRUD, Import & Sharing (/api/docs/*)
   ├── Server-side HTML Sanitization (sanitize-html)
   └── Mongoose 9 ODM ──▶ MongoDB Atlas M0
```

**Why single-origin?** Deploying the built React bundle directly behind Express eliminates CORS configuration and cross-site (`SameSite=None`) cookie issues on Render + Atlas free tiers, while keeping development ergonomic via Vite's `/api` proxy.

## 2. Data Model & Persistence

Defined in `server/src/models/User.js` and `server/src/models/Document.js`:

- **`User`**: `{ email (unique, lowercase), name, passwordHash (bcryptjs), timestamps }`
- **`Document`**: `{ title (1–200 chars, default "Untitled document"), content (sanitized HTML string, default ""), owner (ObjectId<User>, indexed), sharedWith ([ObjectId<User>], indexed), timestamps }`

List queries (`GET /api/docs`) project out `content` and sort by `updatedAt` descending, returning `{ owned, shared }` with populated `owner` metadata.

## 3. Security & Access Control

- **Authentication:** `POST /api/auth/login` validates input with Zod, compares bcrypt hashes, and issues a 7-day JWT in an `httpOnly`, `sameSite: 'lax'` cookie (`secure` in `production`). Login is protected by `express-rate-limit`.
- **Authorization (`canAccess` & `isOwner`):**
  - `canAccess(doc, userId)` is true iff `userId` is `doc.owner` or present in `doc.sharedWith`.
  - Users without access receive **`404 Not Found`** (never `403`) on `GET`, `PATCH`, `DELETE`, and share endpoints so document IDs cannot be enumerated.
  - Editors in `sharedWith` can read and `PATCH` content/title, but receive **`403 Forbidden`** when attempting owner-only actions (`DELETE`, `POST /share`, `DELETE /share/:userId`).
- **HTML Sanitization:** Every write (`PATCH /api/docs/:id`) and import (`POST /api/docs/import`) passes HTML through `sanitizeContent()` (`server/src/lib/sanitize.js`), allowing only `p, h1, h2, h3, strong, em, u, s, ul, ol, li, br, blockquote, code, pre` with `allowedAttributes: {}`.
- **Fail-Fast Config & No Hardcoded Secrets:** `server/src/config.js` loads `.env` via Node 24's `process.loadEnvFile` and validates all environment variables at boot with Zod. Passwords never appear in source code; `seed.js` reads `SEED_PASSWORD` on demand via `getSeedPassword()`.

## 4. File Import Pipeline

`POST /api/docs/import` uses `multer` memory storage (2 MB limit) and `server/src/lib/importFile.js`:
1. Reject any extension other than `.txt`, `.md`, or `.docx` (`400`).
2. Convert buffer in memory:
   - `.txt` → HTML-escaped paragraphs and `<br>` line breaks
   - `.md` → `marked.parse(...)`
   - `.docx` → `mammoth.convertToHtml({ buffer })`
3. Sanitize the converted HTML with `sanitizeContent()` and save a new `Document` owned by the caller. No raw uploaded files are written to disk or external storage.

## 5. Prioritization & Tradeoffs

- **Last-write-wins concurrency:** Chosen over WebSockets/CRDTs so core document CRUD, rich text, import, sharing, persistence, tests, and deployment are rock-solid within a 4–6 hour timebox.
- **No viewer-only role or version history:** Kept permissions binary (`owner` vs `editor` in `sharedWith`) to keep access checks auditable in one helper.
- **What I would build next (2–4 hours):**
  1. Optimistic concurrency check (`updatedAt` / version field on `PATCH`) to warn before overwriting a collaborator's newer save.
  2. Read-only `viewer` role alongside `editor` in `sharedWith`.
  3. Markdown / `.docx` export and basic document revision snapshots.
