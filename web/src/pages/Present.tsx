import { FormEvent, useEffect, useState } from "react";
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
  const [leaderboard, setLeaderboard] = useState<LeaderboardEntry[]>([]);
  const [finalStandings, setFinalStandings] = useState<LeaderboardEntry[]>([]);
  const [shareBase, setShareBase] = useState(window.location.origin);

  const gameId = gameIdParam ? Number(gameIdParam) : undefined;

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
        setLeaderboard((msg.payload.leaderboard as LeaderboardEntry[]) ?? []);
      } else if (msg.type === "final_results") {
        setPhase("finished");
        setFinalStandings((msg.payload.standings as LeaderboardEntry[]) ?? []);
      }
    });

    ws.onopen = () => setWsStatus("connected");
    ws.onclose = () => setWsStatus("disconnected");

    return () => ws.close();
  }, [gameId]);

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
        <>
          {reveal && question && (
            <>
              <h2>Correct answer: {question.options[reveal.correct_option_index]}</h2>
              <ul className="bank-list">
                {question.options.map((opt, i) => (
                  <li key={i}>
                    <span>{opt}</span>
                    <span>{reveal.distribution[i] ?? 0}</span>
                  </li>
                ))}
              </ul>
            </>
          )}
          {phase === "leaderboard" && (
            <>
              <h2>Leaderboard</h2>
              <ul className="bank-list roster-list">
                {leaderboard.map((entry, i) => (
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
        </>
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
