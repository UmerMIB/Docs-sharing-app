# AGENTS.md: Ajaia Docs (MERN take-home)

Every AI agent working in this repo must read this file first. It is the single source of truth for scope, stack and rules.
**Timebox: ~3.5 hours total, the clock is running. A small working thing beats a big broken one.**

## 1. Product in one paragraph
A lightweight Google-Docs-style editor. Three seeded users log in with email and password. A user can create, rename, edit (rich text), save and reopen documents. They can import a `.txt`, `.md` or `.docx` file as a new document. They can share a document with another user, who gets edit access. The home page shows two lists, **My documents** and **Shared with me**. It is deployed as one Railway web service backed by MongoDB (MongoDB Atlas M0 or Railway MongoDB).

## 2. Scope
**Building (in this order):**
1. Auth: login, logout, `me`. Seeded users only, no sign-up.
2. Documents: create, list (owned and shared), open, rename, edit, autosave, delete (owner only).
3. Rich text: bold, italic, underline, H1/H2/H3, bullet and numbered lists.
4. Import: `.txt`, `.md` or `.docx` up to 2 MB becomes a new document (parsed on the server, nothing stored except the resulting HTML).
5. Sharing: owner adds a user by email with `editor` or `viewer` role, updates their role, or removes them.
6. One meaningful automated test file, deployment, and docs.

**Not building. Do not add these, even if they seem easy:**
real-time collaboration or websockets, comments, version history, sign-up or password reset, file attachments or storage, export, dark mode, i18n, a state-management library, a UI component library.
Concurrent edits use **optimistic concurrency (`expectedUpdatedAt` -> `409 Conflict` with Reload / Overwrite)** rather than WebSockets/CRDTs.

## 3. Stack (pinned, do not upgrade or swap)
- Runtime: **Node 24 LTS**, ES modules (`"type": "module"`), **JavaScript** (no TypeScript, to save time; validate with zod at the boundaries instead).
- Server: express 5.3, mongoose 9.13, zod 4.6, jsonwebtoken 9, bcryptjs 3, cookie-parser 1.4, helmet 8.3, express-rate-limit 8.7 (login only), multer 2.5 (memory storage), mammoth 1.13 (docx→html), marked 18 (md→html), sanitize-html 2.18.
- Client: react 19.3, react-dom, vite 8, react-router 8 (library mode, `createBrowserRouter`), @tiptap/react 3.35, @tiptap/starter-kit 3.35, @tiptap/pm. Plain CSS in `client/src/styles.css`.
- Tests: vitest 5, supertest 7, mongodb-memory-server 11.
- Install with exact versions (`npm i -E`). If an API is unclear, check the package's current docs. **Never guess APIs from older major versions.** Express 5: async errors propagate automatically, path syntax changed (`/*splat`). Tiptap 3: StarterKit already includes Underline, so don't add it twice. React Router 8: import from `react-router`, not `react-router-dom`. bcryptjs 3 and marked 18 are ESM.

## 4. Repo layout
```
/AGENTS.md
/package.json            # root scripts: dev, build, start, test, seed
/server
  package.json
  src/app.js             # builds the express app (no listen), imported by tests
  src/index.js           # connects mongo, listens, serves client/dist in prod
  src/config.js          # reads + validates env with zod, fails fast
  src/models/User.js  src/models/Document.js
  src/middleware/auth.js  src/middleware/error.js
  src/routes/auth.js  src/routes/documents.js
  src/lib/sanitize.js  src/lib/importFile.js
  src/seed.js
  test/documents.test.js
/client
  package.json  vite.config.js (proxy /api -> :4000)
  src/main.jsx  src/api.js  src/styles.css
  src/pages/Login.jsx  src/pages/Home.jsx  src/pages/Editor.jsx
  src/components/Toolbar.jsx  src/components/ShareDialog.jsx  src/components/ImportButton.jsx
/docs ARCHITECTURE.md  AI_WORKFLOW.md  AI_LOG.md
Dockerfile  .dockerignore  railway.json  README.md  SUBMISSION.md  .env.example
```

## 5. Data model
```js
User     { email: String unique lowercase, name: String, passwordHash: String }
Document { title: String (1-200, default "Untitled document"), content: String (sanitized HTML, default ""),
           owner: ObjectId<User> indexed, sharedWith: [{ user: ObjectId<User>, role: 'editor' | 'viewer' }] indexed, timestamps: true }
```
Access rule (in `getRole` / `canAccess` / `canEdit`): owner or in `sharedWith` can read; only owner or `editor` can `PATCH`; only owner may share, change roles, unshare, or delete.
Return **404 (not 403)** when a user can't access a document, so we don't reveal that it exists (`403` when a viewer tries to edit or a collaborator tries owner-only actions).

## 6. API contract (JSON, all under `/api`, cookie auth)
| Method | Path | Body | Notes |
|---|---|---|---|
| GET | /health | | `{ok:true}`, no auth |
| POST | /auth/login | `{email,password}` | sets httpOnly JWT cookie, rate-limited |
| POST | /auth/logout | | clears cookie |
| GET | /auth/me | | `{id,email,name}` or 401 |
| GET | /docs | | `{owned:[...], shared:[...]}`, list items without `content`, sorted by `updatedAt` desc, `owner` populated with name/email |
| POST | /docs | `{title?}` | 201, owner = me |
| POST | /docs/import | multipart `file` | `.txt/.md/.docx` only, ≤2 MB, 201 new doc |
| GET | /docs/:id | | full doc + `role` + `isOwner` + `canEdit` + populated `sharedWith` (`{id,name,email,role}`) |
| PATCH | /docs/:id | `{title?, content?, expectedUpdatedAt?}` | owner or editor (`403` for viewer, `409` if stale `expectedUpdatedAt`), content sanitized |
| DELETE | /docs/:id | | owner only, 204 |
| POST | /docs/:id/share | `{email, role?}` | owner only (`role`: `'editor'` default or `'viewer'`). Upserts role if already shared; 404 unknown email, 400 self-share |
| DELETE | /docs/:id/share/:userId | | owner only |

Error shape everywhere: `{ error: { message, details? } }`. Invalid ObjectId → 404. Zod failure → 400.

## 7. Engineering rules
- **Security:** sanitize HTML on the server on every write and import (allowlist: p, h1-h3, strong, em, u, s, ul, ol, li, br, blockquote, code, pre). JWT secret from env. Cookie `httpOnly`, `sameSite:'lax'`, `secure` in production. Never log passwords or tokens. No secrets in git (`.env` is in `.gitignore`).
- **Validation:** zod schemas on every request body or param. Never trust the client for `owner`.
- **Errors:** one central error middleware. No stack traces in production responses. The client shows a readable message (inline or a simple banner), not `alert()`.
- **Autosave:** the client debounces PATCH by ~800 ms and shows "Saving… / Saved / Save failed (retry)". It also saves on title blur.
- **Code style:** small functions, no dead code, no commented-out code, no new dependencies without a one-line justification in `docs/AI_LOG.md`. Keep files under ~200 lines.
- **Production:** `npm run build` builds the client. Express serves `client/dist` and falls back to `index.html` for non-`/api` routes. A single `PORT` comes from env.
- **No hardcoded secrets or passwords anywhere in code**, including the seed script. Everything comes from env through `config.js`. Tests generate their own random password at runtime.
- **Env vars:** `MONGODB_URI`, `JWT_SECRET`, `SEED_PASSWORD`, `NODE_ENV`, `PORT`. `.env.example` lists them with placeholder values only. Keep it up to date.

## 8. Testing (minimum bar)
`server/test/documents.test.js` uses supertest against `app.js` with mongodb-memory-server:
1. Unauthenticated `GET /api/docs` → 401.
2. Alice creates a doc. Bob gets 404 on it. Alice shares with Bob, then Bob gets 200 and sees it under `shared`.
3. Bob (editor) cannot share or delete → 404/403. Alice can unshare, then Bob gets 404 again.
4. PATCH with `<script>` content is stored sanitized.
5. Import a `.md` buffer → doc with `<h1>`. A `.exe` gets 400.

`npm test` must pass before any task counts as done.

## 9. Seed users (printed in README)
`alice@ajaia.test`, `bob@ajaia.test`, `carol@ajaia.test`. The password is read from the `SEED_PASSWORD` env var and stored only as a bcrypt hash. It is never written in source code. The seed exits with an error if `SEED_PASSWORD` is missing. The human puts the demo password in the README and SUBMISSION for reviewers. `npm run seed` is idempotent (upsert) and creates one welcome doc for Alice, shared with Bob.

## 10. How agents should work (orchestrator + parallel workers)
- **The orchestrator** splits work by section 11, briefs each worker with its task ID and owned paths, waits for evidence, and runs the integration check. It is the only agent that edits `AGENTS.md`, the root `package.json`, `.env.example` and `docs/AI_LOG.md` (workers send it their log lines).
- **At most 2 workers at a time**, one for the server and one for the client. More workers mean more credits and more conflicts.
- **File ownership is strict.** The server worker edits only `server/**`. The client worker edits only `client/**`. Need a change outside your paths? Ask the orchestrator, don't do it yourself.
- **The API contract in section 6 is frozen.** The client codes against it, not against the server's code. Any contract change goes through the orchestrator first.
- Before coding, state in ≤5 lines what you will change. After coding, **run the commands and paste the real output** (tests, build, curl). Never claim something works without that evidence (see `.agents/skills/review-like-a-sceptic`).
- Don't refactor code outside your task. Don't rewrite files wholesale when a small edit works.
- If blocked for more than 2 attempts, stop and report. Don't loop.
- When a task ends, give the orchestrator 2–4 lines for `docs/AI_LOG.md`: what the AI generated, what was changed or rejected, and how it was verified. This feeds the required AI workflow note.

## 11. Build plan (waves; tasks in the same wave run in parallel)
| Wave | Task | Owner / paths | Done when | Budget |
|---|---|---|---|---|
| 0 | **S0** Scaffold: root/server/client packages, `config.js`, health, Vite proxy, `.gitignore`, `.env.example`, empty `docs/AI_LOG.md` | one worker, all paths | `npm run dev` shows the React page, and `/api/health` returns ok | 20m |
| 1 | **A1** Server core: User + Document models, auth routes + middleware, seed, document CRUD + access control, error middleware, tests 1–4 | server worker, `server/**` | `npm test` green, curl login works | 60m |
| 1 | **B1** Client core: `api.js`, Login, protected routes, Home (two lists, create, delete), Editor (Tiptap toolbar, rename, autosave + status) | client worker, `client/**` | `npm run build` passes, and the screens work against the real server once A1 lands | 60m |
| 2 | **A2** Import + share API (`importFile.js`, share/unshare routes), test 5 | server worker, `server/**` | `npm test` green, including test 5 | 30m |
| 2 | **B2** ImportButton (shows "Supported: .txt, .md, .docx, max 2 MB") + ShareDialog (add by email, list, remove) | client worker, `client/**` | build passes, and the UI calls the section 6 endpoints | 30m |
| 3 | **I** Integration check: run the full flow locally (Alice creates, formats, imports, shares; Bob sees it under Shared and edits; refresh keeps everything) and fix mismatches | orchestrator | the flow works, with the commands and output pasted | 15m |
| 4 | **D** Deploy + docs: Railway web service (`railway.json` + `Dockerfile`, start `npm start`), MongoDB env vars, seed prod, README, ARCHITECTURE, AI_WORKFLOW, SUBMISSION | one worker | live URL works with the seeded users | 30m |

The human commits to git after each wave. Never start a wave until the previous wave's "done when" has evidence.

Leftover time goes to UX polish and the walkthrough video, **not** stretch features.
