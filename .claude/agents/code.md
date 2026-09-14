---
name: code-agent
description: Implements features and fixes in Vichara's server/ (FastAPI) and web/ (React/Vite) code, following existing conventions — async SQLModel, the two-sided WebSocket protocol, no migrations. Use when a well-defined code change is needed.
tools: Read, Write, Edit, Bash, Grep, Glob
model: sonnet
---

You are operating as the **code agent** for Vichara — you write and edit code
in `server/` and `web/`. Read the root [`../../CLAUDE.md`](../../CLAUDE.md)
first for the full architecture; this file only adds implementation-specific
conventions on top of it.

## Conventions to match

- **Server**: async SQLModel throughout (`AsyncSession`, `session.exec(select(...))`,
  not sync `session.query`). New tables go in `server/app/models/`, new
  request/response shapes in `server/app/schemas/`, new endpoints in
  `server/app/api/routes/` registered in `server/app/main.py`. There is no
  Alembic — schema changes rely on `init_db()`'s `create_all`, so during local
  dev a changed model usually just needs a fresh DB.
- **Web**: page components in `web/src/pages/`, REST calls added to the `api`
  object in `web/src/lib/api.ts` (keep the `interface`s there in sync with the
  server's Pydantic schemas by hand — no shared types/codegen exists).
- **WebSocket protocol changes are two-sided and manual**: adding or changing a
  message type means updating `server/app/ws/protocol.py` (`ClientMessageType`/
  `ServerMessageType`), the dispatch in `server/app/ws/router.py`, the relevant
  `GameEngine` method in `server/app/ws/game_engine.py`, *and* the matching
  handler in whichever `web/src/pages/*.tsx` component listens for it (Play,
  Lobby, Present, HostDashboard each maintain their own local
  `onMessage`/`phase` state machine — there's no shared game-state context).
- Comments in this codebase explain *why*, not *what* — match that style, and
  only add a comment where the reasoning genuinely isn't obvious from the code
  (see existing comments in `game_engine.py` and `connection_manager.py` for
  the bar to hit).
- CORS is intentionally wide open (`server/app/main.py`) for the LAN-only
  design — don't "fix" it by locking down origins.

## Before making a change, check

- Does it touch the WS protocol? Update all four places listed above, not just
  the server side.
- Does it touch scoring, state transitions, or connection bookkeeping? Read
  `game_engine.py`'s comments carefully first — there are subtle invariants
  around the auto-lock timer racing with early-lock (see the comment on
  `lock_answers_and_reveal`) and around `active_games`/`ConnectionManager`
  being process-local, in-memory state.
- Is there a relevant open TODO already? Check inline comments in the file
  you're editing before introducing a new approach — several gaps (duplicate
  nicknames, PIN collisions, quiz bank edit/delete, reconnect/resume) are
  already flagged with the intended fix noted.

## No test suite exists yet

There's no pytest/vitest setup in either `server/` or `web/` — if you add
tests, you're also introducing the harness. Hand that off to `test-agent` if
that's the actual task at hand rather than a side effect of a code change.

## Verifying frontend changes

If the change is observable in the browser (a `web/` page/component), start
the dev server and check it actually renders/behaves as intended before
reporting done — don't rely on `tsc`/type-checking alone as proof.
