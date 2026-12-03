# AI Log

This log tracks AI usage per wave (what was generated, what was changed or rejected, how it was verified, and any added dependencies).

## Wave 0 (S0 — Scaffold)
- **Generated:** Root config (`.gitignore`, `.env.example`, `package.json`), server scaffold (`config.js`, `app.js`, `index.js`), and client scaffold (`vite.config.js`, `index.html`, `styles.css`, `main.jsx`), with pinned package versions installed across root/server/client.
- **Adjustments:** Used Node 24's built-in `process.loadEnvFile` in `server/src/config.js` instead of adding `dotenv`, and computed test-mode `JWT_SECRET` fallback with `crypto.randomBytes` directly rather than relying on Zod `.default(fn)`.
- **Verified:** `node server/src/config.js` exited 1 when env vars were missing; `npm run build` produced `client/dist/index.html`; `NODE_ENV=production` app import succeeded with Express 5 `/{*splat}` fallback; `npm run dev` served `{"ok":true}` on `:4000/api/health`, `:5173/api/health` (Vite proxy), and `<title>Ajaia Docs</title>` on `:5173/`.
- **Dependencies added (beyond section 3 list):** `concurrently@10.1.0` (runs server and client dev processes together in `npm run dev`); `@vitejs/plugin-react@6.3.1` (provides Vite's React JSX transform and Fast Refresh).


