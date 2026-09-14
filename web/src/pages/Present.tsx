import { FormEvent, useEffect, useLayoutEffect, useRef, useState } from "react";
import { useNavigate, useParams } from "react-router-dom";
import { api, GameOut } from "../lib/api";
import { connectToGame, ServerMessage } from "../lib/ws";
import { getShareableBaseUrl } from "../lib/shareUrl";
import { avatarDataUri } from "../lib/avatar";

type Phase = "lobby" | "question" | "reveal" | "leaderboard" | "finished";

interface QuestionPayload {
  question_index: number;
  total_questions: number;
  text: string;
  options: string[];
  time_limit_seconds: number;
  image_url: string | null;
}

interface RevealPayload {
  correct_option_index: number;
  distribution: number[];
}

interface RosterPlayer {
  nickname: string;
  color: string;
  avatar_seed: string;
}

interface LeaderboardEntry {
  nickname: string;
  score: number;
  color: string;
  avatar_seed: string;
}

// A leaderboard row plus what changed since the previous broadcast, so the
// big-screen view can animate rank movement/score gains/drop-outs instead of
// just replacing the list in place each time. `leaving` rows are ones that
// fell out of the server's top-5 payload — kept around briefly to animate
// them out rather than vanishing instantly.
interface LeaderboardRow extends LeaderboardEntry {
  rank: number;
  scoreDelta?: number;
  rankStatus: "new" | "up" | "down" | "same";
  leaving?: boolean;
}

const OPTION_COLORS = ["#e74c3c", "#3498db", "#f1c40f", "#2ecc71"];

/**
 * Public, unauthenticated "big screen" view — connects to the same
 * WebSocket every player/host uses, but as a read-only spectator (no
 * token, no player_id). Meant to be pulled up on a shared/projected
 * screen so everyone can see the PIN, question, reveal, and leaderboard
 * without needing to be the host. Stands in for the TV app described in
 * docs/01-architecture.md until that's actually built.
 *
 * Reachable two ways: /present/:gameId directly (linked from the Host
 * Dashboard once a game exists), or /present with a PIN entry form for
 * anyone who only has the PIN.
 */
export default function Present() {
  const { gameId: gameIdParam } = useParams();
  const navigate = useNavigate();

  const [pinInput, setPinInput] = useState("");
  const [lookupError, setLookupError] = useState<string | null>(null);

  const [game, setGame] = useState<GameOut | null>(null);
  const [wsStatus, setWsStatus] = useState<"connecting" | "connected" | "disconnected">(
    "connecting",
  );

  const [phase, setPhase] = useState<Phase>("lobby");
  const [roster, setRoster] = useState<RosterPlayer[]>([]);
  const [question, setQuestion] = useState<QuestionPayload | null>(null);
  const [reveal, setReveal] = useState<RevealPayload | null>(null);
  const [leaderboardRows, setLeaderboardRows] = useState<LeaderboardRow[]>([]);
  const [finalStandings, setFinalStandings] = useState<LeaderboardEntry[]>([]);
  const [shareBase, setShareBase] = useState(window.location.origin);

  // Row DOM nodes keyed by nickname (a stable identity across broadcasts,
  // same as elsewhere in this app) + each row's last measured screen
  // position — used to FLIP-animate reordering when ranks shift between
  // leaderboard broadcasts, rather than just snapping to the new order.
  const rowRefs = useRef(new Map<string, HTMLLIElement>());
  const rowPositions = useRef(new Map<string, number>());

  const gameId = gameIdParam ? Number(gameIdParam) : undefined;

  // Diffs a new leaderboard broadcast against the currently-displayed rows
  // to compute rank/score movement, and marks anyone who fell out of the
  // top 5 as "leaving" (kept on screen briefly, faded out) rather than
  // dropping them immediately.
  function applyLeaderboardUpdate(entries: LeaderboardEntry[]) {
    setLeaderboardRows((prevRows) => {
      const isFirstLeaderboard = prevRows.length === 0;
      const prevByNickname = new Map(
        prevRows.filter((r) => !r.leaving).map((r) => [r.nickname, r]),
      );

      const nextRows: LeaderboardRow[] = entries.map((entry, index) => {
        const rank = index + 1;
        if (isFirstLeaderboard) {
          return { ...entry, rank, rankStatus: "same" };
        }
        const prev = prevByNickname.get(entry.nickname);
        if (!prev) {
          return { ...entry, rank, rankStatus: "new" };
        }
        const scoreDelta = entry.score - prev.score;
        const rankStatus: LeaderboardRow["rankStatus"] =
          prev.rank > rank ? "up" : prev.rank < rank ? "down" : "same";
        return { ...entry, rank, scoreDelta: scoreDelta > 0 ? scoreDelta : undefined, rankStatus };
      });

      const nextNicknames = new Set(nextRows.map((r) => r.nickname));
      const droppedRows: LeaderboardRow[] = [...prevByNickname.values()]
        .filter((r) => !nextNicknames.has(r.nickname))
        .map((r) => ({ ...r, leaving: true }));

      if (droppedRows.length > 0) {
        // Purge the "ghost" dropped-out rows once their fade-out animation
        // has had time to finish, instead of leaving them in state forever.
        setTimeout(() => {
          setLeaderboardRows((rows) => rows.filter((r) => !r.leaving));
        }, 1500);
      }

      return [...nextRows, ...droppedRows];
    });
  }

  useEffect(() => {
    getShareableBaseUrl().then(setShareBase);
  }, []);

  // Fetch the game record (mainly for the PIN, to display in the lobby
  // phase) whenever we land on /present/:gameId directly.
  useEffect(() => {
    if (!gameId) return;
    api
      .getGame(gameId)
      .then(setGame)
      .catch((err) => setLookupError(err instanceof Error ? err.message : "Game not found"));
  }, [gameId]);

  useEffect(() => {
    if (!gameId) return;

    setWsStatus("connecting");
    const ws = connectToGame(gameId, (msg: ServerMessage) => {
      if (msg.type === "lobby_update") {
        setRoster((msg.payload.players as RosterPlayer[]) ?? []);
      } else if (msg.type === "question") {
        setPhase("question");
        setQuestion(msg.payload as unknown as QuestionPayload);
        setReveal(null);
      } else if (msg.type === "reveal") {
        setPhase("reveal");
        setReveal(msg.payload as unknown as RevealPayload);
      } else if (msg.type === "leaderboard") {
        setPhase("leaderboard");
        applyLeaderboardUpdate((msg.payload.leaderboard as LeaderboardEntry[]) ?? []);
      } else if (msg.type === "final_results") {
        setPhase("finished");
        setFinalStandings((msg.payload.standings as LeaderboardEntry[]) ?? []);
      }
    });

    ws.onopen = () => setWsStatus("connected");
    ws.onclose = () => setWsStatus("disconnected");

    return () => ws.close();
  }, [gameId]);

  // FLIP-animate leaderboard reordering: capture each row's on-screen
  // position before this render's reorder lands, then afterwards offset any
  // row that moved back to where it used to be and transition it into its
  // new spot, so rank changes read as movement rather than a jump-cut.
  useLayoutEffect(() => {
    const newPositions = new Map<string, number>();
    rowRefs.current.forEach((el, nickname) => {
      newPositions.set(nickname, el.getBoundingClientRect().top);
    });

    rowRefs.current.forEach((el, nickname) => {
      const prevTop = rowPositions.current.get(nickname);
      const newTop = newPositions.get(nickname);
      if (prevTop == null || newTop == null || prevTop === newTop) return;

      const delta = prevTop - newTop;
      el.style.transition = "none";
      el.style.transform = `translateY(${delta}px)`;
      requestAnimationFrame(() => {
        el.style.transition = "transform 450ms ease";
        el.style.transform = "";
      });
    });

    rowPositions.current = newPositions;
  }, [leaderboardRows]);

  async function handlePinSubmit(e: FormEvent) {
    e.preventDefault();
    setLookupError(null);
    try {
      const found = await api.getGameByPin(pinInput);
      navigate(`/present/${found.id}`);
    } catch (err) {
      setLookupError(err instanceof Error ? err.message : "No game found for that PIN");
    }
  }

  if (!gameId) {
    return (
      <div className="page present">
        <h1>Vichara — Big Screen</h1>
        <form onSubmit={handlePinSubmit}>
          <label>
            Game PIN
            <input
              value={pinInput}
              onChange={(e) => setPinInput(e.target.value)}
              inputMode="numeric"
              maxLength={6}
              required
            />
          </label>
          {lookupError && <p className="error">{lookupError}</p>}
          <button type="submit">Show game</button>
        </form>
      </div>
    );
  }

  const joinUrl = game ? `${shareBase}/join?pin=${game.pin}` : null;

  return (
    <div className="page present">
      {lookupError && <p className="error">{lookupError}</p>}

      {phase === "lobby" && (
        <>
          <h1>Game PIN</h1>
          <p className="present-pin">{game?.pin ?? "------"}</p>
          {joinUrl && <p className="join-url">{joinUrl}</p>}
          <h2>Players ({roster.length})</h2>
          <ul className="bank-list roster-list">
            {roster.map((p) => (
              <li key={p.nickname} style={{ borderLeft: `4px solid ${p.color}` }}>
                <img className="avatar-small" src={avatarDataUri(p.avatar_seed)} alt="" />
                <span>{p.nickname}</span>
              </li>
            ))}
            {roster.length === 0 && <li className="status">Waiting for players to join...</li>}
          </ul>
        </>
      )}

      {phase === "question" && question && (
        <>
          <h2>
            Question {question.question_index + 1} / {question.total_questions}
          </h2>
          <p className="question-text">{question.text}</p>
          <div className="options-grid">
            {question.options.map((opt, i) => (
              <div
                key={i}
                className="option-button"
                style={{ backgroundColor: OPTION_COLORS[i % OPTION_COLORS.length] }}
              >
                {opt}
              </div>
            ))}
          </div>
        </>
      )}

      {(phase === "reveal" || phase === "leaderboard") && (
        // Two-column layout: leaderboard (left) alongside the reveal/answers
        // panel (right) once the leaderboard phase lands. During a bare
        // reveal (leaderboard not yet present) the reveal column is the only
        // child, so it naturally fills the row via flex-grow — see .present-column-reveal.
        <div className="present-columns">
          {phase === "leaderboard" && (
            <div className="present-column present-column-leaderboard">
              <h2>Leaderboard</h2>
              <ul className="bank-list roster-list leaderboard-list">
                {leaderboardRows.map((row) => (
                  <li
                    key={row.nickname}
                    ref={(el) => {
                      if (el) rowRefs.current.set(row.nickname, el);
                      else rowRefs.current.delete(row.nickname);
                    }}
                    className={`leaderboard-row${row.leaving ? " leaderboard-row-leaving" : ""}`}
                    style={{ borderLeft: `4px solid ${row.color}` }}
                  >
                    <img className="avatar-small" src={avatarDataUri(row.avatar_seed)} alt="" />
                    <span>
                      {row.leaving ? "—" : row.rank}. {row.nickname}
                      {row.leaving ? (
                        <span className="rank-badge rank-down">OUT</span>
                      ) : (
                        row.rankStatus !== "same" && (
                          <span
                            key={`${row.rank}-${row.rankStatus}`}
                            className={`rank-badge rank-${row.rankStatus}`}
                          >
                            {row.rankStatus === "up" && "▲"}
                            {row.rankStatus === "down" && "▼"}
                            {row.rankStatus === "new" && "NEW"}
                          </span>
                        )
                      )}
                    </span>
                    <span>
                      {row.score}
                      {row.scoreDelta ? (
                        <span key={`score-${row.score}`} className="score-delta">
                          +{row.scoreDelta}
                        </span>
                      ) : null}
                    </span>
                  </li>
                ))}
              </ul>
            </div>
          )}
          {reveal && question && (
            <div className="present-column present-column-reveal">
              <h2>Correct answer: {question.options[reveal.correct_option_index]}</h2>
              <ul className="bank-list">
                {question.options.map((opt, i) => (
                  <li key={i}>
                    <span>{opt}</span>
                    <span>{reveal.distribution[i] ?? 0}</span>
                  </li>
                ))}
              </ul>
            </div>
          )}
        </div>
      )}

      {phase === "finished" && (
        <>
          <h1>Final standings</h1>
          <ul className="bank-list roster-list">
            {finalStandings.map((entry, i) => (
              <li key={entry.nickname} style={{ borderLeft: `4px solid ${entry.color}` }}>
                <img className="avatar-small" src={avatarDataUri(entry.avatar_seed)} alt="" />
                <span>
                  {i + 1}. {entry.nickname}
                </span>
                <span>{entry.score}</span>
              </li>
            ))}
          </ul>
        </>
      )}

      <p className="status present-status">connection: {wsStatus}</p>
    </div>
  );
}
