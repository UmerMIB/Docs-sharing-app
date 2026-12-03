# AI Log

This log tracks AI usage per wave (what was generated, what was changed or rejected, how it was verified, and any added dependencies).

## Wave 0 (S0 — Scaffold)
- **Generated:** Root config (`.gitignore`, `.env.example`, `package.json`), server scaffold (`config.js`, `app.js`, `index.js`), and client scaffold (`vite.config.js`, `index.html`, `styles.css`, `main.jsx`), with pinned package versions installed across root/server/client.
- **Adjustments:** Used Node 24's built-in `process.loadEnvFile` in `server/src/config.js` instead of adding `dotenv`, and computed test-mode `JWT_SECRET` fallback with `crypto.randomBytes` directly rather than relying on Zod `.default(fn)`.
- **Verified:** `node server/src/config.js` exited 1 when env vars were missing; `npm run build` produced `client/dist/index.html`; `NODE_ENV=production` app import succeeded with Express 5 `/{*splat}` fallback; `npm run dev` served `{"ok":true}` on `:4000/api/health`, `:5173/api/health` (Vite proxy), and `<title>Ajaia Docs</title>` on `:5173/`.
- **Dependencies added (beyond section 3 list):** `concurrently@10.1.0` (runs server and client dev processes together in `npm run dev`); `@vitejs/plugin-react@6.3.1` (provides Vite's React JSX transform and Fast Refresh).



## Wave 1 (A1 Server Core + B1 Client Core)
- **A1 (Server Core):** Generated Mongoose `User`/`Document` models, JWT cookie auth + rate-limited login, document CRUD with server-side HTML sanitization, central error middleware, idempotent seed script, and integration tests 1–4. Adjusted `express-rate-limit` to delegate to `AppError(429, ...)` for consistent error JSON and used Mongoose 9 `{ returnDocument: 'after' }`.
- **B1 (Client Core):** Generated `api.js`, `auth.jsx`, `main.jsx` (React Router 8), `Login.jsx`, `Home.jsx`, `Editor.jsx`, `Toolbar.jsx` (Tiptap 3), and `styles.css`. Used Tiptap 3 `useEditorState` for reactive toolbar states and synced normalized HTML on load to prevent spurious PATCHes.
- **Verified:** `npm test` (4/4 passing via Vitest + Supertest + `mongodb-memory-server`) and `npm run build` (150 modules built in 481 ms).

## Wave 2 (A2 Import & Share API + B2 ImportButton & ShareDialog)
- **A2 (Server Import & Share):** Added `importFile.js` (`.txt`, `.md`, `.docx` parsing + sanitization), Multer 2 MB memory upload, `POST /api/docs/import`, `POST /api/docs/:id/share`, `DELETE /api/docs/:id/share/:userId`, and upgraded `server/test/documents.test.js` to all 5 required tests. Fixed uppercase extension stripping in `deriveTitle` and `<br />` normalization expectations.
- **B2 (Client Import & Share):** Added `ImportButton.jsx` (with `"Supported: .txt, .md, .docx, max 2 MB"` helper text and client-side pre-checks), `ShareDialog.jsx` (add/list/remove shared users, Escape/backdrop close), and wired both into `Home.jsx` and `Editor.jsx`.
- **Verified:** `npm test` (5/5 passing) and `npm run build` (152 modules built in 172 ms).

## Wave 3 (I — End-to-End Integration Check)
- **Verified:** Ran full production-mode (`NODE_ENV=production`) E2E verification against `client/dist`, `server/src/index.js`, `server/src/seed.js`, and `mongodb-memory-server`.
- **Checks passed:** Double-run `seed.js` idempotency (3 users, 1 welcome doc); `/` and `/docs/:id` SPA fallback; `/api/health`; Alice login, create, format + `<script>` sanitization; `.md`, `.txt`, and `.docx` imports + `.exe` 400 rejection; Alice shares with Bob; Bob sees under `shared`, edits, receives 403 on delete; Alice sees Bob's edit, unshares (Bob gets 404), and deletes doc (204).
- **Adjustments:** None required in `server/**` or `client/**` (zero contract mismatches found).

## Wave 4 (D — Deployment Config & Documentation)
- **Generated:** `render.yaml`, `README.md`, `docs/ARCHITECTURE.md`, `docs/AI_WORKFLOW.md`, and `SUBMISSION.md` with explicit placeholders for live Render URL, walkthrough video URL, and reviewer demo password.
- **Verified:** Final `npm test`, `npm run build`, secret scan (`git grep`), and clean git commit history across all waves.

## Stretch Wave (Role-Based Sharing: `owner` / `editor` / `viewer`)
- **Critiqued & Changed Plan:** Rejected the initial Markdown/Print export option after identifying an 800 ms autosave race condition, Tiptap `<li><p>` conversion edge cases, and lower rubric depth; selected full-stack `viewer` vs `editor` permissions instead.
- **Generated:** `{ user, role }` subdocument schema + `getRole`/`canEdit` helpers in `Document.js`, `403` viewer write-guard and role upsert in `documents.js`, role selector + live role switcher in `ShareDialog.jsx`, read-only Tiptap mode (`setEditable`, hidden `Toolbar`, `View only` badges) in `Editor.jsx` and `Home.jsx`, and test 6 in `documents.test.js`.
- **Verified:** `npm test` (6/6 passing), `npm run build`, and full production-mode E2E check including `seed.js` idempotency and Carol viewer/editor role transitions.

## Deployment Switch (Render → Railway)
- **Critiqued & Changed Plan:** Inspected Railpack's upstream `core/providers/node/node.go` and found its default `GetInstallFolder` only copies `/app/node_modules` (missing nested `server/node_modules` in a non-workspace layout) and `NODE_ENV=production` skips Vite `devDependencies` unless `--include=dev` is passed. Chose `railway.json` + a multi-stage `node:24-bookworm-slim` `Dockerfile` + `.dockerignore` instead of relying on implicit buildpack heuristics.
- **Generated:** Removed `render.yaml`; added `railway.json`, `Dockerfile`, and `.dockerignore`; pinned `engines.node` to `"24.x"` and added `--include=dev` to client install in `package.json`; updated `AGENTS.md`, `README.md`, `SUBMISSION.md`, and `docs/ARCHITECTURE.md`.
- **Verified:** Validated `railway.json` structure against `railway.schema.json`, ran `npm test`, `npm run build`, production server smoke test (`/api/health` + SPA fallback), and `git grep` check for leftover Render references or secrets.

## Hardening Pass (Optimistic Concurrency Conflict Detection)
- **Generated:** Optional `expectedUpdatedAt` precondition on `PATCH /api/docs/:id` returning `409 Conflict`, serialized in-flight save queue + `ShareDialog` timestamp sync + inline **Reload latest / Overwrite with mine** banner in `Editor.jsx`, and test 7 in `documents.test.js`.
- **Adjustments:** Enforced strictly monotonic `updatedAt` (`Math.max(Date.now(), existing.updatedAt + 1)` with `timestamps: false`) so back-to-back saves within the same millisecond still advance `updatedAt`, and serialized concurrent `performSave` calls via `savingRef`/`queuedSaveRef` to prevent self-conflicts during rapid typing.
- **Verified:** `npm test` (7/7 passing), `npm run build`, and full production-mode E2E check.

## Stretch Wave 2 (Export `.md` + Print/PDF, Version History, Comments & Suggestions)
- **Generated:** `Comment.js` model, `versions` snapshots on `Document.js`, `exportMarkdown.js` (handling Tiptap `<li><p>` lists and preserving `<u>`), `docExtras.js` routes (`/export`, `/versions`, `/comments`), `HistoryDialog.jsx`, `CommentsSidebar.jsx`, `@media print` CSS, and integration tests 8–10.
- **Adjusted/Fixed:** Fixed regex ordering in `exportMarkdown.js` so `<u>` tags and inline `<code>` spans aren't stripped by tag-cleanup pass; prevented duplicate `.comment-suggestion` CSS class collision on card vs replacement text; flushed debounced autosave before Markdown export/checkpoint creation.
- **Verified:** `npm test` (10/10 passing), `npm run build` (clean Vite build), and production-mode server verification.

## Role Upgrade (`commenter` / "Can comment")
- **Generated:** Added `'commenter'` permission tier alongside `'editor'` and `'viewer'` (`canComment` helper in `Document.js`, Zod enum + `canComment` flag in `documents.js`, comment/suggestion access guards in `docExtras.js`, `Can comment` option & badges in `ShareDialog.jsx`, `Home.jsx`, `Editor.jsx`, and `CommentsSidebar.jsx`).
- **Verified:** Updated tests 6 and 10 in `server/test/documents.test.js`; `npm test` (10/10 passing) and `npm run build` green.

## Polish & Doc Sync (Password Toggle + Documentation Alignment)
- **Generated:** Password visibility eye/eye-off toggle in `client/src/pages/Login.jsx` & `client/src/styles.css`; synced `AGENTS.md`, `README.md`, `SUBMISSION.md`, `docs/ARCHITECTURE.md`, and `docs/AI_WORKFLOW.md` with the final feature set (`commenter` role, export, version history, comments/suggestions, live Railway URL) and removed all timebox/budget phrasing.
- **Verified:** `npm test` (10/10 passing), `npm run build` (154 modules), and `git grep` check confirming zero timebox references or hardcoded secrets.
