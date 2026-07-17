# CLAUDE.md

This file provides guidance to Claude Code (claude.ai/code) when working with code in this repository.

## What this is

Vichara: a LAN-only, Kahoot-style live quiz game for reasoning questions. No public
cloud hosting — a host machine on the local network runs the game server and
PostgreSQL; players join over Wi-Fi via mobile/TV apps (not started yet) or the web
app. See `docs/01-architecture.md` (stack/design rationale) and
`docs/02-functional-flow.md` (end-to-end host/player flow, state machine walkthrough,
edge cases) for the full picture — read these before making non-trivial changes,
they contain the "why" behind most design decisions.

Two components exist today:
- **`server/`** — Python/FastAPI host server: REST + WebSocket API, PostgreSQL storage.
- **`web/`** — React (Vite/TS) web app for browser-based login/join/play.

Mobile (Flutter: Android/iOS/Windows) and TV (Android TV/Flutter, Apple TV/native)
apps are not started.

Despite the READMEs saying "scaffold," most of the core gameplay loop is
implemented end-to-end (game engine, WS protocol, REST routes, all web pages). When
in doubt about current status, read the code in `server/app/ws/game_engine.py` and
`web/src/pages/` rather than trusting the READMEs' "Next steps" sections.

## Commands

### Server (`server/`)
```
cp .env.example .env          # set DATABASE_URL, JWT_SECRET (see app/config.py for all settings)
python -m venv .venv && source .venv/bin/activate
pip install -r requirements.txt
uvicorn app.main:app --host 0.0.0.0 --port 8000 --reload
```
Tables are created automatically on startup (`init_db` in `app/database.py` calls
`SQLModel.metadata.create_all`) — there are no migrations (no Alembic yet), so
schema changes just require a fresh DB or manual ALTERs.

No test suite or lint config exists yet in `server/`.

### Web (`web/`)
```
npm install
npm run dev       # binds all interfaces, port 5173; proxies /api and /ws to :8000 (vite.config.ts)
npm run build      # tsc -b && vite build
npm run preview
```
No test suite exists yet in `web/`.

## Architecture

### Server (`server/app/`)
```
main.py            FastAPI app, router wiring, lifespan (DB init, admin bootstrap, mDNS)
config.py           Settings from environment (.env), pydantic-settings
database.py         Async SQLAlchemy/SQLModel engine + session; init_db() = create_all (no migrations)
bootstrap.py         ensure_admin_account(): promotes/creates ADMIN_USERNAME to ADMIN on every startup
models/              SQLModel tables: User, QuizBank, Question, GameSession, GamePlayer, PlayerAnswer
schemas/             Pydantic request/response models
auth/                bcrypt password hashing (security.py, NOT passlib — see comment on why),
                     JWT issue/verify, get_current_user/get_current_host/get_current_admin deps
api/routes/          REST: auth (register/login/me), admin (user role mgmt), quizzes (CRUD),
                     games (create/join/lookup by PIN), server_info (LAN IP for shareable links)
ws/                  WebSocket: connection_manager (per-game connection registry, broadcast/unicast),
                     game_engine (state machine + scoring, one GameEngine instance per live game in
                     `active_games` dict), protocol (message envelope + enums), router (the single
                     /ws/games/{game_id} endpoint all client types connect to)
discovery/mdns.py    Advertises `_vichara._tcp.local.` via zeroconf so native apps can auto-discover
```

**Roles**: `UserRole` is `player` (default on self-registration) / `host` / `admin`.
Only an admin can promote a user to host (`POST /api/admin/users/{id}/role`) — there's
no self-serve way to become a host. The very first admin comes from
`ADMIN_USERNAME`/`ADMIN_PASSWORD` env vars via `bootstrap.ensure_admin_account()`,
re-checked on every startup.

**Guests vs accounts**: Players joining a game are usually guests — nickname only, no
account, represented by `GamePlayer` with `user_id = None`. Hosts always need an
account (`role = host` or `admin`). `GamePlayer` carries its own copy of
`color`/`avatar_seed` rather than joining back to `User`, since guests have none.

**The single WebSocket endpoint** (`ws/router.py`, `/ws/games/{game_id}`) is shared by
every client type (TV, host controller, mobile player, web player, and read-only
spectators like the `Present` big-screen view). The connecting role is inferred from
query params: `?token=<jwt>` (host, if the decoded user matches
`game.host_user_id`), `?player_id=<id>` (guest/player, from the join REST response),
or neither (anonymous spectator — receives all broadcasts, can't act). A logged-in
non-host token currently gets no role at all — REST player accounts aren't linked to
a `GamePlayer` yet (`/api/games/join` is guest-only); see the TODO in `router.py`.

**Game state machine** (`ws/protocol.py` `GameStateName`, mirrored in
`models/game.py` `GameStatus`):
```
lobby -> question_active -> answers_locked -> reveal -> leaderboard -> (next question_active | finished)
```
The server is the single source of truth; every client is a dumb renderer of
whatever gets broadcast. `GameEngine` (one instance per live game, keyed by
`game_id` in the module-level `active_games` dict) owns all transitions and opens
its own short-lived DB session per operation — this is what lets the background
auto-lock timer (an `asyncio.Task` with no associated HTTP/WS request) persist
results independently. Answers lock either when the auto-lock timer fires or as
soon as every currently-connected player has answered (Kahoot-style early lock).
Scoring is `score_for_answer()`: fixed base points, decayed by response latency
within the question's time window; no streak bonus yet.

**Known scaling limit**: `ConnectionManager` and `active_games` are both
process-local, in-memory dicts — fine for a single-process LAN host, but would need
a shared broker (e.g. Redis pub/sub) if the server ever ran multi-worker.

### Web app (`web/src/`)
```
main.tsx / App.tsx     Routing (react-router-dom) + AuthProvider wiring; route guards:
                        RequireAuth (logged in), RequireHost (role host/admin), RequireAdmin
state/AuthContext.tsx   Login/logout/register, JWT in localStorage, hydrates `user` via
                        /api/auth/me on load (`ready` flag guards role-gated routes during hydration)
lib/api.ts              REST client (fetch wrapper with auth headers); mirrors server schemas
lib/ws.ts                WebSocket client — deliberately dumb, just ships/receives messages;
                          game-state handling lives in page components
lib/avatar.ts, colors.ts DiceBear avatar generation (offline/bundled) + color palette
pages/
  Login.tsx / Register.tsx  Account auth (host-only in practice; player join stays guest-first)
  Join.tsx                    Guest nickname + PIN entry, no login (matches native app UX)
  Lobby.tsx                    Waiting room, live roster over WS
  Play.tsx                     In-game player view: question/options/timer/reveal/leaderboard
  Present.tsx                  Public, unauthenticated big-screen view (connects as WS spectator)
  HostDashboard.tsx            Quiz bank management + create-game entry point for hosts
  AdminPanel.tsx                User list + role promotion (admin-only)
```

Routing is guest-first by design: `/join`, `/lobby/:gameId`, `/play/:gameId`, and
`/present(/:gameId)` require no auth at all. Only `/host` (RequireHost) and `/admin`
(RequireAdmin) are gated — matches the "no login to play, login only to host"
architecture decision in `docs/01-architecture.md`.

## Cross-cutting notes

- CORS on the server is wide open (`allow_origins=["*"]`) — intentional for a
  LAN-only server that any device's browser may hit directly (Web App), not an
  oversight.
- `web/src/lib/ws.ts` and `server/app/ws/protocol.py` must be kept in sync manually
  — there's no shared schema/codegen between them.
- When adding a new WS message type, update `protocol.py` (`ClientMessageType` /
  `ServerMessageType`), the `GameEngine`/`router.py` dispatch, and the corresponding
  page component's message handler in `web/src/pages/`.
