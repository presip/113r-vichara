# Vichara Host Server

Python/FastAPI backend: REST for auth + quiz management, WebSocket for
live gameplay, PostgreSQL for storage. Runs on a LAN machine; no
internet dependency. See `../docs/01-architecture.md` for the full design.

**Status: functional.** Auth/roles, quiz bank CRUD (create/list, no edit/delete
yet), game creation/join, and the full WebSocket game loop
(`app/ws/game_engine.py`: lobby → question_active → answers_locked → reveal →
leaderboard → finished, with Kahoot-style scoring) are implemented and wired
into `app/ws/router.py`'s message dispatch.

## Setup

**All commands below assume your working directory is `server/`** — run `cd server` from the repo root first.

1. Point at your existing Postgres instance — create `.env` with at least:
   ```
   DATABASE_URL=postgresql+asyncpg://user:pass@host:5432/vichara
   JWT_SECRET=some-random-secret
   ```
   See `app/config.py` for every setting (JWT expiry, mDNS service name,
   `ADMIN_USERNAME`/`ADMIN_PASSWORD`/`ADMIN_EMAIL` for bootstrapping the first
   admin account — registration alone only ever creates a plain player).
2. Install dependencies:
   ```
   python -m venv .venv && source .venv/bin/activate
   pip install -r requirements.txt
   ```
3. Run:
   ```
   uvicorn app.main:app --host 0.0.0.0 --port 8000 --reload
   ```
   Tables are created automatically on startup (`init_db`) — fine for
   this scaffold stage, but plan to switch to Alembic migrations before
   any real data is on the line.

## Layout

```
app/
  main.py            FastAPI app, router wiring, lifespan (DB init, admin bootstrap, mDNS)
  config.py           Settings from environment (.env)
  database.py         Async SQLAlchemy engine/session, init_db() = create_all (no migrations yet)
  bootstrap.py         ensure_admin_account(): creates/promotes ADMIN_USERNAME to admin on every startup
  models/             SQLModel tables: User, QuizBank, Question, GameSession, GamePlayer, PlayerAnswer
  schemas/            Pydantic request/response models
  auth/                bcrypt password hashing, JWT issue/verify, current-user/host/admin dependencies
  api/routes/         REST: auth (register/login/me), admin (list users, set role), quizzes (create/list, no edit/delete yet), games (create/join/lookup by PIN), server_info (LAN IP for shareable links)
  ws/                  WebSocket: connection_manager, game_engine (state machine + scoring), protocol (message types), router (the /ws/games/{game_id} endpoint)
  discovery/mdns.py    LAN advertisement so native apps can auto-discover this server
```

## Next steps (not in this pass)

- Alembic migrations instead of `create_all`.
- PUT/DELETE for quiz banks and individual questions.
- Duplicate-nickname handling, PIN-collision retry, true reconnect/resume flow, host-disconnect pause.
- Link logged-in (non-guest, non-host) players to a `GamePlayer` over the WebSocket — currently only guest join (`/api/games/join`) creates one.
- Rate limiting / basic abuse guards on `/api/auth/*` even though this is LAN-only.
- Automated tests (none yet).
