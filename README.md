# Ajaia Docs

A lightweight collaborative document editor built on the MERN stack (MongoDB, Express 5, React 19, Node 24 LTS) with Tiptap 3 rich-text editing, server-side file import, and owner/editor document sharing.

- **Live URL:** `[TODO: INSERT RENDER LIVE URL]`
- **Cold-start note:** Deployed on Render's free tier, so the first request after inactivity may take ~50 seconds to wake up.

## Features Built

- **Authentication:** Seeded accounts with email + password login, bcryptjs hashing, and JWT stored in an `httpOnly`, `sameSite: 'lax'` cookie (`secure` in production). Login is rate-limited.
- **Document Management:** Create, rename (autosaves on blur/Enter), edit, autosave (~800 ms debounce with `Saving… / Saved / Save failed (retry)` indicator), reopen, and delete (owner only with inline confirmation).
- **Rich-Text Editor:** Tiptap 3 toolbar supporting **Bold**, *Italic*, <u>Underline</u>, Headings (`H1`, `H2`, `H3`), bullet lists, and numbered lists.
- **File Import:** Upload `.txt`, `.md`, or `.docx` files (**max 2 MB**) to convert them on the server into new editable documents. Nothing is stored in object/file storage—only the sanitized HTML document is persisted in MongoDB.
- **Sharing & Role-Based Access Control (Stretch Enhancement):** Home page splits documents into **My documents** and **Shared with me** (displaying `Can edit` or `View only` badges). Owners can share by email with either **`editor`** or **`viewer`** permissions, switch a collaborator's role live, or remove them. Viewers get a clean read-only editor (`Toolbar` hidden, title locked) and `403` on write attempts; unauthorized users get `404` so document IDs cannot be enumerated.

### Supported File Upload Types
- `.txt` (plain text converted to paragraphs and line breaks)
- `.md` (Markdown parsed via `marked`)
- `.docx` (Word documents parsed via `mammoth`)
- **Maximum size:** `2 MB`

### Deliberate Scope Cuts
- Real-time collaboration / WebSockets / presence cursors (concurrent edits are **last-write-wins**)
- Comments, suggestion mode, and document version history
- User sign-up, password reset, binary file attachments, export, dark mode, and i18n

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

## Deploying to Render + MongoDB Atlas (Free Tier)

1. **MongoDB Atlas M0:** Create a free M0 cluster, create a database user, allow network access (`0.0.0.0/0` for Render free-tier dynamic IPs), and copy the `mongodb+srv://...` connection string.
2. **Render Web Service:** Connect your GitHub repository using the included `render.yaml` Blueprint (or create a Web Service manually):
   - **Build Command:** `npm run install:all && npm run build`
   - **Start Command:** `npm start`
   - **Health Check Path:** `/api/health`
   - **Environment Variables:** `NODE_ENV=production`, `MONGODB_URI=<your-atlas-uri>`, `JWT_SECRET=<random-secret>`
3. **Seed production database:** From your local terminal (pointing `MONGODB_URI` to Atlas) or Render Shell, run once:
   ```bash
   MONGODB_URI="<your-atlas-uri>" JWT_SECRET="<any-16+-char-secret>" SEED_PASSWORD="<chosen-demo-password>" npm run seed
   ```
