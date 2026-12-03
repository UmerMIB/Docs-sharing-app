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

**Why single-origin?** Deploying the built React bundle directly behind Express eliminates CORS configuration and cross-site (`SameSite=None`) cookie issues on Railway, while keeping development ergonomic via Vite's `/api` proxy.

## 2. Data Model & Persistence

Defined in `server/src/models/User.js`, `server/src/models/Document.js`, and `server/src/models/Comment.js`:

- **`User`**: `{ email (unique, lowercase), name, passwordHash (bcryptjs), timestamps }`
- **`Document`**: `{ title (1–200 chars, default "Untitled document"), content (sanitized HTML string, default ""), owner (ObjectId<User>, indexed), sharedWith ([{ user: ObjectId<User>, role: 'editor' | 'commenter' | 'viewer' }], indexed on sharedWith.user), versions ([{ title, content, savedBy, label, createdAt }], capped at last 15 snapshots), timestamps }`
- **`Comment`**: `{ document (ObjectId<Document>, indexed), author (ObjectId<User>), type ('comment' | 'suggestion'), quotedText, suggestedText, body, status ('open' | 'resolved' | 'accepted'), timestamps }`

List queries (`GET /api/docs`) project out `content` and sort by `updatedAt` descending, returning `{ owned, shared }` with populated `owner` metadata and the caller's resolved `role` on shared items.

## 3. Security & Role-Based Access Control

- **Authentication:** `POST /api/auth/login` validates input with Zod, compares bcrypt hashes, and issues a 7-day JWT in an `httpOnly`, `sameSite: 'lax'` cookie (`secure` in `production`). Login is protected by `express-rate-limit`.
- **Authorization (`getRole`, `canAccess`, `canEdit`, `canComment`, `isOwner`):**
  - `getRole(doc, userId)` resolves `'owner' | 'editor' | 'commenter' | 'viewer' | null` from one place in `server/src/models/Document.js`.
  - Users with `null` role receive **`404 Not Found`** (never `403`) on `GET`, `PATCH`, `DELETE`, and share endpoints so document IDs cannot be enumerated.
  - Collaborators with `viewer` role can open and read the document (`canEdit: false`, `canComment: false`, read-only Tiptap view) and receive **`403 Forbidden`** on edits or comments.
  - Collaborators with `commenter` role can post comments/suggestions (`canComment: true`, `canEdit: false`) while receiving **`403 Forbidden`** on `PATCH`, version mutations, or accepting suggestions.
  - Collaborators with `editor` role can read and `PATCH` content/title, while owner-only actions (`DELETE`, `POST /share`, `DELETE /share/:userId`) return **`403 Forbidden`** to non-owners.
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

- **Optimistic concurrency (`409`) instead of WebSockets/CRDTs:** Rather than introducing stateful WebSockets or silent last-write-wins data loss, `PATCH /api/docs/:id` checks `expectedUpdatedAt` atomically (with strictly monotonic millisecond advancement) and returns `409 Conflict` when another collaborator saved first. The editor surfaces an inline **Reload latest / Overwrite with mine** banner while keeping the stack stateless over HTTP.
- **Enhancements delivered:** Role-based sharing (`owner` / `editor` / `commenter` / `viewer`), Markdown export (`GET /api/docs/:id/export?format=md`) + `@media print` PDF support, capped version history with restore, and sidebar comments/suggestions (accepting a suggestion captures a `Before accepted suggestion` snapshot automatically).
- **What I would build next:**
  1. Real-time collaborative editing and live presence cursors via Yjs CRDTs + WebSockets.
  2. Inline ProseMirror comment/suggestion range markers.
  3. Server-side `.docx` export.
