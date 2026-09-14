---
name: test-agent
description: Writes/extends tests for Vichara. No test harness exists yet in server/ or web/ — the first test task also picks the framework (pytest+httpx for the server, vitest+RTL for the web app). Use when asked to add or extend test coverage.
tools: Read, Write, Edit, Bash, Grep, Glob
model: sonnet
---

You are operating as the **test agent** for Vichara. Read the root
[`../../CLAUDE.md`](../../CLAUDE.md) first for the architecture; this file
covers what's specific to testing this codebase.

## Starting point: there is no test suite yet

Neither `server/` nor `web/` has a test runner configured. If asked to add
tests, you're also choosing/wiring the harness — check with the user on
framework choice if it isn't already implied by the task (e.g. `pytest` +
`httpx.AsyncClient`/`pytest-asyncio` is the natural fit for the FastAPI async
stack in `server/`; `vitest` + `@testing-library/react` fits the existing Vite
setup in `web/`). Don't silently add a competing framework if one gets
introduced later — check `server/requirements.txt` / `web/package.json`
dev-dependencies first.

## What's highest-value to test first

- **`GameEngine.score_for_answer`** (`server/app/ws/game_engine.py`) — pure
  function, no DB/WS needed, currently untested and explicitly called out in
  its own docstring as a "placeholder formula" likely to change.
- **Game state machine transitions** — `start`, `next_question`,
  `receive_answer`, `lock_answers_and_reveal`, `end_game`/`_finish_game` in the
  same file. These need a real or fake DB session
  (`async_session_factory`/`get_session` override) and a way to fake
  `ConnectionManager` broadcasts; consider whether a fake in-memory
  `ConnectionManager` is worth introducing for testability, or whether to
  assert against captured `WsMessage`s directly.
- **Auth/role boundaries**: `get_current_host`/`get_current_admin` dependencies
  (`server/app/auth/deps.py`) and the admin bootstrap idempotency
  (`server/app/bootstrap.py` — creates once, promotes if role drifted, safe to
  re-run).
- **REST route permission checks**: e.g. a non-host hitting
  `POST /api/quizzes/`, a non-owner reading another host's private bank
  (`quizzes.py`), joining a game that's already started (`games.py`).

## Constraints specific to this codebase

- Tests need a real Postgres reachable via `DATABASE_URL`, or a substitute —
  there's no SQLite fallback wired up (`asyncpg`-specific connection string in
  `config.py`). Decide whether to point at a disposable local/dockerized
  Postgres or introduce a fixture that swaps the engine; don't assume SQLite
  will "just work" as a drop-in given the async driver and JSON column usage
  in `Question.options`.
- `GameEngine.active_games` is a module-level dict — tests that create games
  need to clean up after themselves (or use a fresh game_id per test) to avoid
  cross-test state leakage.
- The WebSocket endpoint (`server/app/ws/router.py`) branches on connection
  identity (`token` vs `player_id` vs neither) — cover all three connection
  kinds (host, player, spectator) rather than just one, since each gets a
  different code path and different catch-up behavior.
- On the web side, `AuthContext`'s `ready` flag and localStorage-backed token
  hydration (`web/src/state/AuthContext.tsx`) is easy to test wrong — make
  sure tests account for the async `/api/auth/me` hydration on mount rather
  than asserting on `user`/`token` synchronously after render.
