# AI-Native Workflow Note

## 1. AI Tools Used
- **Antigravity IDE (Planning + Orchestrator & Parallel Subagents):**
  - **Planning phase:** Used `challenge-the-brief` and `plan-before-build` to lock scope, verify live npm package versions/peer dependencies on Node 24 LTS, and author `AGENTS.md` as the single source of truth.
  - **Execution phase:** Orchestrator coordinated strictly scoped parallel workers (`server-worker` owning `server/**` and `client-worker` owning `client/**`) against a frozen API contract across structured waves, verifying tests and builds between waves.

## 2. Where AI Materially Sped Up Work
- **Parallel vertical slices:** Running server (`A1`, `A2`) and client (`B1`, `B2`) workers concurrently against the frozen Section 6 API contract prevented merge conflicts while cutting end-to-end build time nearly in half.
- **Boilerplate & test scaffolding:** Generating Express 5 routes, Zod validation schemas, Mongoose models, Tiptap 3 toolbar/editor wiring, and the Vitest + Supertest + `mongodb-memory-server` test suite with zero manual wiring drift.
- **End-to-end production harness:** Spinning up an isolated production-mode Express + `MongoMemoryServer` verification script (`seed.js` idempotency, `.txt`/`.md`/`.docx` uploads, sharing, and permissions) in one pass.

## 3. AI-Generated Output Changed or Rejected
- **Rejected hardcoded demo password in `AGENTS.md` & code:** Initial `AGENTS.md` draft included a literal demo password for `seed.js`; replaced it with `SEED_PASSWORD` read on demand from env via `getSeedPassword()`, and made automated tests generate random runtime passwords via `crypto.randomBytes`.
- **Changed execution model from sequential to 2-worker waves:** Updated `AGENTS.md` to enforce strict directory ownership (`server/**` vs `client/**`) and a frozen API contract so parallel workers never overwrote shared files.
- **Rejected `dotenv` dependency & Zod `.default(fn)`:** Used Node 24's built-in `process.loadEnvFile` in `server/src/config.js` and explicit `?? crypto.randomBytes(...)` fallback for `test` mode.
- **API & package compatibility fixes:**
  - Upgraded `express-rate-limit` handler to emit `AppError(429, ...)` matching `{ error: { message } }`.
  - Used Mongoose 9 `{ returnDocument: 'after' }` instead of deprecated `{ new: true }`.
  - Used Tiptap 3 `useEditorState` for reactive toolbar buttons and `setContent(..., { emitUpdate: false })` on load instead of `shouldRerenderOnTransaction: true` (preventing spurious `PATCH` calls on mount).
  - Fixed `deriveTitle` in `importFile.js` to strip raw `path.extname` before lowercasing so uppercase extensions (`.MD`) are stripped properly, and updated `.txt` expectations for `sanitize-html` `<br />` normalization.
  - **Deferred Markdown/Print, Versioning, and Comments until after Role-Based Sharing (`viewer` / `editor`) & `409` Concurrency:** Critiqued the initial enhancement proposal (catching an 800 ms debounce stale-export race, Tiptap `<li><p>` conversion pitfalls, and thin `window.print()` value), prioritized `owner`/`editor`/`viewer` + `409` conflict detection first, and then layered in `commenter` ("Can comment"), flush-before-export `.md` + `@media print`, capped version snapshots, and sidebar comments/suggestions once core tests were green.
  - **Added stateless optimistic concurrency (`409`) without WebSockets:** Hardened `PATCH /api/docs/:id` with atomic `expectedUpdatedAt` checks (monotonically advancing `updatedAt` to prevent sub-millisecond collisions) and serialized client `performSave` calls + synced `ShareDialog` updates so fast typing or sharing never triggers false self-conflicts.

## 4. How Correctness, UX Quality, and Reliability Were Verified
- **Automated backend suite (`npm test`):** 10/10 Vitest + Supertest integration tests passing against `mongodb-memory-server` (unauthenticated 401, private doc 404 isolation, share/unshare + editor 403 on share/delete, `<script>` HTML sanitization, `.md`/`.txt` import + `.exe` 400 rejection, `viewer` vs `commenter` vs `editor` role enforcement, `409` optimistic concurrency conflict detection, Markdown export, version history save/restore, and comments/suggestion acceptance).
- **Client production build (`npm run build`):** Vite 8 production bundle (`154 modules`) built cleanly with zero errors.
- **Production-mode E2E verification:** Verified `seed.js` idempotency (2 runs → 3 users, 1 welcome doc), Express 5 serving `client/dist` + SPA fallback, real multipart uploads for `.md`, `.txt`, and a generated `.docx` archive, plus full Alice/Bob edit-and-share cycle.
- **Sceptic audit:** Checked `git diff` / `git grep` for hardcoded secrets, `window.alert`/`confirm`, and file ownership boundaries before every wave commit.
