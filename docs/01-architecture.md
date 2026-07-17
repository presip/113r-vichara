# Vichara — Phase 1: Architecture & Technology Stack

Vichara is a LAN-only, Kahoot-style live quiz game for reasoning questions. No public cloud hosting — a host machine on the local network runs the game server, and players/TV join over Wi-Fi.

## 1. System Overview

Five components, all talking to one local server:

- **Host Server** — Python API + WebSocket server. Runs on any machine on the LAN (laptop, mini-PC, Raspberry Pi). Owns quiz content, game state, and scoring.
- **TV App (Big Screen)** — Android TV + Apple TV (tvOS). Acts as the shared "presenter" display: question, timer, live leaderboard, join PIN/QR. No answering happens here.
- **Mobile/Desktop App** — Android, iOS, Windows. Two modes: **Host controller** (create quizzes, run the game) and **Player** (join with PIN/nickname or account login, tap answers).
- **Web App** — browser-based player client served directly by the host server. Lets anyone on the LAN join and play without installing anything, the same way kahoot.it works for Kahoot. Joining is guest nickname-only, same as mobile/TV — no login required; login is only needed for hosting (managing question banks, running a game).
- **Database** — PostgreSQL instance alongside the server. Stores accounts/logins, question banks, sessions, and results.

```
        ┌────────────────────┐
        │   Host Server (LAN) │  Python/FastAPI + WebSocket + PostgreSQL
        └─────────┬────────────┘
       mDNS/WS/REST/HTTP│
   ┌────────────────┼────────────────────┬───────────────┐
   │                 │                    │               │
┌──▼───┐        ┌────▼─────┐        ┌─────▼─────┐   ┌─────▼─────┐
│TV App │        │Mobile App │        │Mobile App │   │ Web App   │
│(host  │        │ (host     │        │ (players, │   │ (browser  │
│display)│       │ controls) │        │  Nx phones)│   │ players)  │
└───────┘        └───────────┘        └───────────┘   └───────────┘
```

No component requires internet access; all traffic stays on the local subnet.

## 2. Why LAN-only changes the design

- Discovery replaces "sign in": players still need to *find* the host on the network (mDNS/Zeroconf broadcast, QR code, or manual IP entry) before joining.
- Joining a game is **nickname-only** everywhere (mobile, TV, and Web App) — no account needed, matching Kahoot's low-friction join. **Account login** (username/password, backed by PostgreSQL) is for hosts only: creating/managing question banks and running games. Optional login for players (to keep score history across games) remains a later nice-to-have, not required for launch.
- PostgreSQL stores host accounts/credentials, question banks, sessions, and results locally — no external identity provider or internet dependency.
- Running Postgres means the server ships as a small stack (API + DB), not a single file — packaged via Docker Compose so "installing the server" is still one command.

## 3. Technology Stack

### Backend (Python API/game server)
- **FastAPI** on **Uvicorn** — REST for quiz CRUD and auth, native **WebSocket** endpoints for real-time gameplay (question push, answers, timer, leaderboard). Also serves the Web App's static build so browsers can reach it directly.
- **PostgreSQL** via **SQLModel** (SQLAlchemy + Pydantic) — accounts/login, question banks, sessions, and results. Chosen over SQLite for proper concurrent writes (many players answering at once) and multi-user login support.
- **python-zeroconf** — advertises the server as `_vichara._tcp.local.` so native apps on the same LAN auto-discover it without typing an IP.
- **Pydantic v2** — message/schema validation for the WebSocket protocol.
- Auth: **JWT** sessions issued on login, used by mobile, TV, and web clients alike.
- Packaging: **Docker Compose** (API container + Postgres container) so "installing the server" is still one command (`docker compose up`).

### Web App (browser-based play)
- **React (Vite)**, built as static assets and served by the same FastAPI server — no separate web host needed.
- Guest nickname join needs no auth at all; login form (same auth/JWT endpoints as the native apps) is only used for the host flow. WebSocket client for live gameplay (question, timer, answer buttons, leaderboard), mirroring the mobile player experience.
- Primary use case: quick joins on any laptop/desktop browser on the LAN without installing an app, and a convenient way for hosts to manage question banks from a desktop browser too.

### Mobile + Windows app
- **Flutter (Dart, latest stable)** — one codebase for Android, iOS, and **Windows desktop**, which is the deciding factor over React Native (no first-party Windows target) or native-per-platform.
- State management: **Riverpod**.
- Realtime: `web_socket_channel`.
- QR join: `mobile_scanner`.
- Local discovery: `multicast_dns` / `nsd` plugins to find the zeroconf-advertised server.

### TV apps
- **Android TV**: same Flutter codebase as mobile, with a TV-specific layout/theme, Leanback launcher entry, and D-pad focus navigation. Flutter runs fine on Android TV since it's still Android.
- **Apple TV (tvOS)**: Flutter has **no tvOS support**, so this is a **separate native app** — Swift/SwiftUI, `URLSessionWebSocketTask` for realtime, focus-engine navigation. Budget it as its own build track, not a port.

### Realtime protocol
- WebSocket, JSON messages, explicit game-state machine: `lobby → question_active → answers_locked → reveal → leaderboard → next_question → final_results`.
- Server is the single source of truth; clients are dumb renderers of whatever state the server broadcasts.

### Scoring
- Kahoot-style: base points for a correct answer, scaled down by response latency within the time window; optional streak bonus for consecutive correct answers.

## 4. Discovery & Joining (no public server)

Native apps (mobile/TV), in order of friction:
1. **QR code** on the TV/host screen encoding `http(s)://<host-ip>:<port>` + game PIN — scan and join instantly.
2. **mDNS/Zeroconf auto-discovery** — app lists hosts found as `_vichara._tcp.local.` on the same subnet.
3. **Manual entry** — IP address + 6-digit PIN, for networks that block multicast (some corporate/guest Wi-Fi).

Web App: browsers can't reliably do mDNS, so the flow is simpler by necessity — scan the same QR code (opens the join page directly, PIN pre-filled) or type the URL/IP shown on the TV screen into any browser, then enter a nickname. No login step for players; hosts reach a separate `/login` page to manage quizzes and run games.

## 5. Open questions for Phase 1 sign-off

- Where does the server run in practice — a dedicated always-on device (e.g., Raspberry Pi) or "whoever hosts starts it on their laptop"? This affects install packaging priority, and Postgres makes that device need a bit more RAM/CPU than SQLite would have.
- Windows: desktop app only, or also a Windows-on-tablet touch scenario?
- Any need for question banks to sync/export between installs (e.g., USB/file import-export of quiz packs), given there's no cloud?
- Do host accounts need different roles/permissions in Postgres (e.g. admin vs. regular host), or is a single `users` table with a `role` flag enough?
- Worth adding optional player login later (persistent stats across games), or does guest-only stay simple by design?
