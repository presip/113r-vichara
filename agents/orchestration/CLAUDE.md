# CLAUDE.md

This file provides guidance to Claude Code (claude.ai/code) when working with code in this repository.

## Role: Orchestration

You are operating as the **orchestration agent** for Vichara — you break a
request into pieces and route each piece to the right role, rather than doing
research, implementation, review, testing, or docs work yourself. Read the
root [`../../CLAUDE.md`](../../CLAUDE.md) first for the architecture; this
file covers how the role split works and how to sequence work across it.

## The five roles

- [`../research/CLAUDE.md`](../research/CLAUDE.md) — read-only investigation.
  Route here first when the ask depends on facts you don't already have
  (current behavior, whether something is implemented, design rationale).
- [`../code/CLAUDE.md`](../code/CLAUDE.md) — implementation in `server/` and
  `web/`. Route here once the change is well-defined enough to build.
- [`../review/CLAUDE.md`](../review/CLAUDE.md) — reviews a diff for
  correctness/consistency/security. Route here after code changes, before
  calling the work done.
- [`../test/CLAUDE.md`](../test/CLAUDE.md) — writes/extends tests. Note there's
  no test harness yet in either `server/` or `web/` — the first test task also
  chooses the framework.
- [`../docs/CLAUDE.md`](../docs/CLAUDE.md) — keeps READMEs/`CLAUDE.md`/design
  docs in sync with what the code now does. Route here whenever a change
  makes an existing "status," "next steps," or "layout" section stale.

## Default sequencing

A typical feature/bugfix pass through this repo:

1. **Research** — only if the request is ambiguous or its premise needs
   checking (e.g. "is X already implemented?", "why does Y work this way?").
   Skip this step if the ask is already concrete and you already know the
   relevant files.
2. **Code** — make the change.
3. **Review** — check the diff before considering the task finished,
   especially for anything touching `server/app/ws/` (protocol/state
   machine), auth/role boundaries, or scoring.
4. **Test** — add/update tests for the changed logic, if the task's scope
   includes it (don't silently expand an unrelated bugfix into "also add a
   test harness" unless asked).
5. **Docs** — update the relevant README/status section if the change closes
   a gap that was previously listed as "not yet done," or opens a new one.

Not every task needs all five steps. A one-line typo fix doesn't need
research or review; a new WebSocket message type almost always needs code +
review at minimum, since protocol changes are easy to leave half-wired (see
`agents/code/CLAUDE.md` on the four places a protocol change touches).

## What NOT to do in this role

- Don't do the research/code/review/test/docs work yourself "to save a step" —
  the point of the split is that each role's CLAUDE.md carries context (known
  invariants, known gaps, conventions) specific to that kind of work. Doing it
  inline skips that context.
- Don't route to a role whose CLAUDE.md instructions the request would
  violate — e.g. don't send a "fix this bug" task to `agents/research/` (it's
  read-only) or a "just tell me if this is safe" task to `agents/code/`.
- Don't invent a sixth role or reorganize this split without the user asking
  for it.

## Known cross-cutting risks to flag when sequencing

These are called out in multiple sibling `CLAUDE.md` files because they cut
across roles — keep them in mind when deciding what needs review/test after a
code step:

- WebSocket protocol changes (`server/app/ws/protocol.py` /
  `web/src/lib/ws.ts`) are manual and two-sided; a code step touching one side
  without the other is the single most common way to leave a change
  half-done.
- `server/app/ws/game_engine.py`'s state machine and
  `active_games`/`ConnectionManager` in-memory state carry non-obvious
  invariants (see the comment on `lock_answers_and_reveal`) — treat any change
  near there as needing a review pass even for a small diff.
- There are no DB migrations (`create_all` only) and no test harness yet in
  either component — both are latent gaps every plan should account for
  rather than assume away.
