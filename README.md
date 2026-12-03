# Ajaia Docs

A lightweight collaborative document editor built on the MERN stack (MongoDB, Express 5, React 19, Node 24 LTS) with Tiptap 3 rich-text editing, server-side file import/export, version history, comments & suggestions, and role-based document sharing.

- **Live URL:** `https://ajaia-docs-production-d85b6f79.up.railway.app`
- **Hosting:** Deployed as a single containerized Node 24 LTS service on Railway (`railway.json` + `Dockerfile`) with health checks on `/api/health`.

## Features Built

- **Authentication:** Seeded accounts with email + password login (including password visibility toggle), bcryptjs hashing, and JWT stored in an `httpOnly`, `sameSite: 'lax'` cookie (`secure` in production). Login is rate-limited.
- **Document Management & Conflict Safety:** Create, rename (autosaves on blur/Enter), edit, autosave (~800 ms debounce with `Saving… / Saved / Save failed (retry)` indicator), reopen, and delete (owner only with inline confirmation). Saves include an **optimistic concurrency check** (`expectedUpdatedAt` -> `409 Conflict`) so collaborators get an inline **Reload latest / Overwrite with mine** prompt instead of silently clobbering each other's edits.
- **Rich-Text Editor:** Tiptap 3 toolbar supporting **Bold**, *Italic*, <u>Underline</u>, Headings (`H1`, `H2`, `H3`), bullet lists, and numbered lists.
- **File Import & Export:** Upload `.txt`, `.md`, or `.docx` files (**max 2 MB**) to convert them on the server into new editable documents (only sanitized HTML is persisted in MongoDB). Export any accessible document back to **Markdown (`.md`)** via `GET /api/docs/:id/export?format=md`, or print/save to **PDF** via clean print stylesheets (`Print / PDF`).
- **Version History:** Periodic automatic snapshots on edits plus manual checkpoints (`History` modal) with one-click restore (automatically saving a `Before restore` checkpoint).
- **Comments & Suggestion Mode:** Commenters, editors, and owners can open the **Comments & Suggestions** sidebar, quote selected text, post comments or suggested replacements, resolve/reopen threads, and let editors/owners **Accept** suggestions directly into the document (`viewer`s are strictly read-only).
- **Sharing & Role-Based Access Control:** Home page splits documents into **My documents** and **Shared with me** (displaying `Can edit`, `Can comment`, or `View only` badges). Owners can share by email with **`editor`**, **`commenter`**, or **`viewer`** permissions, switch a collaborator's role live, or remove them. Unauthorized users get `404` so document IDs cannot be enumerated.

### Supported File Upload Types
- `.txt` (plain text converted to paragraphs and line breaks)
- `.md` (Markdown parsed via `marked`)
- `.docx` (Word documents parsed via `mammoth`)
- **Maximum size:** `2 MB`

### Deliberate Scope Cuts
- Real-time character-by-character CRDT sync / WebSockets / live presence cursors (intentionally skipped for stateless Railway scalability; concurrent saves are protected by `409` optimistic concurrency instead)
- User sign-up, password reset, binary file attachments, dark mode, and i18n

## Seeded Test Accounts

Run `npm run seed` after setting `SEED_PASSWORD` in `.env` (or in the shell) to idempotently create these three accounts and one welcome document owned by Alice and shared with Bob:

| Name | Email | Role in Demo | Password |
|---|---|---|---|
| Alice Chen | `alice@ajaia.test` | Owner of welcome doc | `[SET VIA SEED_PASSWORD — FILL DEMO PASSWORD BEFORE SUBMITTING]` |
| Bob Patel | `bob@ajaia.test` | Collaborator on welcome doc | `[SET VIA SEED_PASSWORD — FILL DEMO PASSWORD BEFORE SUBMITTING]` |
| Carol Diaz | `carol@ajaia.test` | Unshared third user (isolation testing) | `[SET VIA SEED_PASSWORD — FILL DEMO PASSWORD BEFORE SUBMITTING]` |

## Local Setup & Run Instructions

### Prerequisites
- **Node.js 24 LTS** (tested on `v24.18.0`)
- A MongoDB connection string (e.g., free MongoDB Atlas M0 cluster)

### 1. Install dependencies
```bash
npm run install:all
```

### 2. Configure environment variables
Copy `.env.example` to `.env` and fill in your values:
```bash
cp .env.example .env
```
Required variables:
- `MONGODB_URI`: MongoDB Atlas or local MongoDB URI
- `JWT_SECRET`: Random secret string (minimum 16 characters)
- `SEED_PASSWORD`: Password assigned to the 3 seeded users when running `npm run seed` (minimum 8 characters; never committed to git)
- `NODE_ENV`: `development` locally, `production` when serving `client/dist`
- `PORT`: Defaults to `4000`

### 3. Seed the database
```bash
npm run seed
```

### 4. Run in development mode
Starts Express API (`:4000`) and Vite React dev server (`:5173`, proxying `/api` to `:4000`):
```bash
npm run dev
```
Open `http://localhost:5173`.

### 5. Run automated tests
Uses Vitest + Supertest + `mongodb-memory-server` (no external MongoDB required):
```bash
npm test
```

### 6. Build and run in production mode locally
```bash
npm run build
NODE_ENV=production npm start
```

## Deploying to Railway

1. **Database (`MONGODB_URI`):** Choose either:
   - **Railway MongoDB:** In your Railway project, click **+ New → Database → Add MongoDB**, then reference `${{MongoDB.MONGO_URL}}` on the web service, **or**
   - **MongoDB Atlas M0:** Create a free M0 cluster, create a database user, allow network access (`0.0.0.0/0` for Railway dynamic egress IPs), and copy the `mongodb+srv://...` URI.
2. **Railway Web Service:** Create a new service from your GitHub repository (or run `railway up`). Railway automatically detects [`railway.json`](./railway.json) and builds [`Dockerfile`](./Dockerfile):
   - **Builder:** `DOCKERFILE` (`node:24-bookworm-slim` multi-stage build)
   - **Start Command:** `npm start`
   - **Healthcheck Path:** `/api/health`
   - **Variables:**
     - `NODE_ENV=production`
     - `MONGODB_URI=${{MongoDB.MONGO_URL}}` *(or your MongoDB Atlas URI)*
     - `JWT_SECRET=<random-32+-char-secret>`
   - Under **Settings → Networking**, click **Generate Domain** to expose the `*.up.railway.app` HTTPS URL.
3. **Seed production database:** Run once from your local terminal (using your Atlas URI or `railway run` with the public Mongo URL):
   ```bash
   MONGODB_URI="<your-production-mongodb-uri>" JWT_SECRET="<any-16+-char-secret>" SEED_PASSWORD="<chosen-demo-password>" npm run seed
   ```
