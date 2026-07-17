# Vichara — Phase 2: Functional Flow

Builds on Phase 1 architecture. Describes the end-to-end flow across Host Server, TV App, and Mobile App.

## 1. Roles

- **Host** — runs the game, using the mobile/desktop app (or the Web App) in "Host" mode. Manages question banks and controls pacing. Always signs in with a Vichara account (stored in PostgreSQL).
- **Players** — join as a **guest with a nickname** — no account, no login — on mobile, TV, *and* the Web App. Matches Kahoot's low-friction join everywhere. Optional player login (to keep score history across games) is a possible future addition, not required to play.
- **TV App** — passive shared display, mirrors server state; no direct interaction from the audience.

## 2. Setup Flow (before a game)

1. Host starts the Python server stack on a LAN machine (`docker compose up`, bringing up the API container and the PostgreSQL container together). Server advertises itself via mDNS and starts listening on a fixed port; the Web App is served from the same address.
2. Host opens the mobile app (or a browser) in **Host mode**, logs into their Vichara account, and connects to the local server automatically (discovered via mDNS) or by picking it from a discovered-hosts list / typing the URL.
3. Host creates or selects a **question bank** (set of reasoning questions: MCQ or True/False, each tagged with category/difficulty, correct answer, time limit, optional image).
4. Host taps **Create Game** → server generates a 6-digit **Game PIN** and a session record; TV shows the PIN, a QR code, and the web join URL.

## 3. Join Flow (players)

**Mobile/TV app:**
1. Player opens the app in **Player mode**.
2. App attempts auto-discovery (mDNS); if a host is found, shows it directly. Otherwise player scans the **QR code** shown on the TV app, or manually types PIN + host IP.
3. Player enters a **nickname** (guest, one tap), then taps Join.
4. Server adds player to the lobby; TV app shows nicknames appearing live in the lobby grid, and the player's phone shows a "waiting for host to start" screen.

**Web App:**
1. Player scans the QR code (opens the join page in their default browser, PIN pre-filled) or types the join URL shown on the TV screen.
2. Player enters a **nickname** — no login, same guest join as mobile/TV. (A separate `/login` page exists, but that's for hosts only.)
3. Player enters/confirms the Game PIN if it wasn't embedded in the QR link, and joins the lobby the same way mobile players do — same WebSocket protocol, same lobby view on the TV.

## 4. TV App — Host Display

- Shows the Game PIN and QR code prominently until the host starts the game.
- Live-updating list of joined nicknames in the lobby.
- During play: current question, timer bar, answer-option shapes/colors — mirrors what's on each player's own device (see below), so it also works as a shared display for spectators.
- Between questions: answer distribution chart, then a Top 5 leaderboard.
- End of game: podium (top 3) and full final standings.

## 5. Gameplay Loop (per question)

1. Host taps **Next Question** on their controller.
2. Server broadcasts `question_active` over WebSocket to all clients simultaneously, with question text/image, options, and duration.
3. TV app and each player's own device (phone or Web App) both render the full question text and option text, overlaid on the colored answer buttons — players don't need to look up at a shared screen to read the question, only to see the timer/reveal/leaderboard if they choose.
4. Players tap/click an option (mobile or web). Server timestamps each answer as it arrives and locks the first answer per player (no changing after submission, consistent with a Kahoot-style single-shot mechanic).
5. When the timer expires (or all players have answered), server transitions to `answers_locked`, computes results:
   - Correct answer marked.
   - Points per player = `base_points × f(response_time)` for correct answers, 0 for incorrect/no answer, with an optional streak multiplier for consecutive correct answers.
6. Server broadcasts `reveal`: TV shows the correct answer and the distribution of player choices; each player's phone shows correct/incorrect + points earned + running rank.
7. Server broadcasts `leaderboard`: TV shows current Top 5; players see their own position.
8. Host taps **Next Question**, loop repeats from step 1. Host can also **skip** or **end game early**.

## 6. End of Game

1. After the last question, server broadcasts `final_results`.
2. TV app shows the final podium (1st–3rd) and full leaderboard.
3. Player phones show individual final rank, score, and accuracy.
4. Host app offers **Save Results** (CSV/JSON to local disk) and **Play Again** (same or new question bank, new PIN).

## 7. Question Bank Management (Host mode, outside a live game)

- Create/edit/delete questions: text, question type (MCQ/True-False), 2–4 options, correct answer, per-question time limit, optional image, reasoning category/difficulty tags.
- Group questions into named quizzes/banks.
- Import/export a quiz bank as a file (since there's no cloud sync) so banks can be shared between installs via USB/AirDrop/file share.

## 8. Error & Edge Cases

- **Player disconnects mid-question**: server keeps their last-locked answer (if any) and marks them "reconnecting" on the TV; rejoin uses the same nickname+PIN to resume in the same session.
- **Host disconnects**: game pauses; TV shows "reconnecting to host"; game resumes if host reconnects within a grace period, otherwise session ends and partial results are saved.
- **Duplicate nicknames**: server appends a suffix or rejects with a prompt to pick another.
- **No players joined when host starts**: block start with a warning, since there's nothing to score.

## 9. Open questions for Phase 2 sign-off

- Minimum/maximum players per session, and does that change UI (leaderboard paging, lobby grid layout)?
- Should players be able to see their own answer history after the game (per-question breakdown), or only the final summary? Without a required player account, this would only persist for the current session unless optional login gets built later.
- Any offline/single-player practice mode against a question bank, without needing a live session at all?
- If optional player login gets built later, should a guest be able to convert mid-game into a logged-in account and keep their in-progress score, or is that a post-game-only action?
- Host account password reset / recovery on a network with no internet access — local admin reset only, or is some offline mechanism needed?
