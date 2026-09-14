# Vichara

LAN-only, Kahoot-style live quiz game for reasoning questions. No public
cloud hosting — a host machine on the local network runs the game, and
players join via mobile app, TV app, or a browser.

- **`docs/`** — architecture (Phase 1) and functional flow (Phase 2) design docs.
- **`server/`** — Python/FastAPI host server: REST + WebSocket API, PostgreSQL storage. See `server/README.md`.
- **`web/`** — React web app for browser-based login/join/play. See `web/README.md`.
- Mobile (Flutter: Android/iOS/Windows) and TV (Android TV/Flutter, Apple TV/native) apps: not started yet.

## Current status

Server and web app are **functional end-to-end** for a full game: register/login
(with roles player/host/admin), admin-granted host access, quiz bank creation,
game creation with a PIN, guest nickname join, live lobby, the full
`lobby → question_active → answers_locked → reveal → leaderboard → finished`
loop with Kahoot-style scoring, a public no-login "Present" big-screen view
(stand-in for the not-yet-built TV app), and mDNS LAN advertisement.

Not yet done:
- No DB migrations — schema changes still require `create_all` (fresh DB) or manual ALTERs.
- No automated tests.
- Quiz banks can be created but not edited/deleted (no PUT/DELETE yet).
- No duplicate-nickname handling, no PIN-collision retry, no rate limiting on auth endpoints.
- No true reconnect/resume flow or host-disconnect pause (a fresh WS connection catches up on the current question, but not mid-reveal/leaderboard state).
- Share links are shown as plain URLs — no QR code rendering yet.
- Logged-in (non-guest, non-host) players aren't linked to a `GamePlayer` over the WebSocket yet — the join flow is still guest-only.
- Mobile (Flutter) and TV apps: not started.

## Running locally

1. `cd server`, then: create `.env` pointing at your Postgres instance (`DATABASE_URL`, `JWT_SECRET`, etc.), `pip install -r requirements.txt`, `uvicorn app.main:app --reload`.
2. `cd web`, then: `npm install`, `npm run dev` — proxies to the server on `:8000`.

The very first admin account comes from `ADMIN_USERNAME`/`ADMIN_PASSWORD`/`ADMIN_EMAIL`
in `server/.env` — everyone else self-registers as a plain player and needs an admin
to grant host access via the Admin panel (`/admin` in the web app).

See each subfolder's README for details.
