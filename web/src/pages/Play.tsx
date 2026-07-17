import { useEffect, useState } from "react";
import { useLocation, useParams } from "react-router-dom";
import { connectToGame, sendMessage, ServerMessage } from "../lib/ws";
import { useAuth } from "../state/AuthContext";

const OPTION_COLORS = ["#e74c3c", "#3498db", "#f1c40f", "#2ecc71"];

interface PlayLocationState {
  playerId?: number;
}

interface YourResult {
  is_correct: boolean;
  points_awarded: number;
  total_score: number | null;
}

interface YourStanding {
  rank: number;
  total_score: number;
  total_players: number;
}

interface LeaderboardEntry {
  nickname: string;
  score: number;
}

interface QuestionPayload {
  question_index: number;
  total_questions: number;
  text: string;
  options: string[];
  time_limit_seconds: number;
  image_url: string | null;
}

type Phase = "waiting" | "question" | "locked" | "reveal" | "leaderboard" | "finished";

/**
 * Player's in-game view: shows the question and full option text directly
 * on the player's own screen, overlaid on the colored answer buttons — no
 * need to look up at a shared/TV screen to read the question. Identifies
 * itself the same way Lobby.tsx does: playerId for guests (handed off via
 * router state), or a JWT for a logged-in host testing the player view.
 *
 * Also tracks "your_standing" — this player's own rank + total points,
 * unicast by the server alongside every leaderboard/final_results
 * broadcast — so a player can see where they stand even when they're not
 * in the top 5 shown on the shared leaderboard.
 */
export default function Play() {
  const { gameId } = useParams();
  const location = useLocation();
  const playerId = (location.state as PlayLocationState | null)?.playerId;
  const { token } = useAuth();

  const [phase, setPhase] = useState<Phase>("waiting");
  const [question, setQuestion] = useState<QuestionPayload | null>(null);
  const [selected, setSelected] = useState<number | null>(null);
  const [yourResult, setYourResult] = useState<YourResult | null>(null);
  const [yourStanding, setYourStanding] = useState<YourStanding | null>(null);
  const [leaderboard, setLeaderboard] = useState<LeaderboardEntry[]>([]);
  const [finalStandings, setFinalStandings] = useState<LeaderboardEntry[]>([]);
  const [socket, setSocket] = useState<WebSocket | null>(null);
  const [error, setError] = useState<string | null>(null);

  useEffect(() => {
    if (!gameId) return;

    const ws = connectToGame(
      Number(gameId),
      (msg: ServerMessage) => {
        if (msg.type === "question") {
          setPhase("question");
          setSelected(null);
          setYourResult(null);
          setError(null);
          setQuestion(msg.payload as unknown as QuestionPayload);
        } else if (msg.type === "answer_received") {
          setPhase("locked");
        } else if (msg.type === "reveal") {
          setPhase("reveal");
        } else if (msg.type === "your_result") {
          setYourResult(msg.payload as unknown as YourResult);
        } else if (msg.type === "your_standing") {
          setYourStanding(msg.payload as unknown as YourStanding);
        } else if (msg.type === "leaderboard") {
          setPhase("leaderboard");
          setLeaderboard((msg.payload.leaderboard as LeaderboardEntry[]) ?? []);
        } else if (msg.type === "final_results") {
          setPhase("finished");
          setFinalStandings((msg.payload.standings as LeaderboardEntry[]) ?? []);
        } else if (msg.type === "error") {
          // Surface it instead of failing silently — e.g. an answer
          // submitted after the server already locked the question.
          setError((msg.payload.detail as string) ?? "Something went wrong");
        }
      },
      { playerId, token: token ?? undefined },
    );

    setSocket(ws);
    return () => ws.close();
  }, [gameId, playerId, token]);

  function answer(index: number) {
    if (phase !== "question" || !socket) return;
    setSelected(index);
    setError(null);
    sendMessage(socket, "submit_answer", { option_index: index });
  }

  return (
    <div className="page play">
      {error && <p className="error">{error}</p>}
      {phase === "waiting" && <p>Waiting for the next question...</p>}

      {(phase === "question" || phase === "locked") && question && (
        <>
          <h2 className="question-text">{question.text}</h2>
          <div className="options-grid">
            {question.options.map((optionText, i) => (
              <button
                key={i}
                className={`option-button${selected === i ? " selected" : ""}`}
                style={{ backgroundColor: OPTION_COLORS[i % OPTION_COLORS.length] }}
                disabled={phase === "locked"}
                onClick={() => answer(i)}
              >
                {optionText}
              </button>
            ))}
          </div>
        </>
      )}

      {phase === "reveal" && (
        <div className="result-banner">
          {yourResult ? (
            <>
              <h2>{yourResult.is_correct ? "Correct!" : "Incorrect"}</h2>
              <p>+{yourResult.points_awarded} points</p>
              {yourResult.total_score != null && <p className="status">Total: {yourResult.total_score}</p>}
            </>
          ) : (
            <p>Was that right? Check the big screen.</p>
          )}
        </div>
      )}

      {phase === "leaderboard" && (
        <div className="result-banner">
          {yourResult && (
            <p className="status">
              {yourResult.is_correct ? "Correct" : "Incorrect"} · +{yourResult.points_awarded} pts
            </p>
          )}
          {yourStanding && (
            <p className="your-standing">
              You're #{yourStanding.rank} of {yourStanding.total_players} · {yourStanding.total_score} pts
            </p>
          )}
          <h3>Leaderboard</h3>
          <ul className="bank-list">
            {leaderboard.map((entry, i) => (
              <li key={entry.nickname}>
                <span>
                  {i + 1}. {entry.nickname}
                </span>
                <span>{entry.score}</span>
              </li>
            ))}
          </ul>
        </div>
      )}

      {phase === "finished" && (
        <div className="result-banner">
          <h2>Final standings</h2>
          {yourStanding && (
            <p className="your-standing">
              You finished #{yourStanding.rank} of {yourStanding.total_players} · {yourStanding.total_score} pts
            </p>
          )}
          <ul className="bank-list">
            {finalStandings.map((entry, i) => (
              <li key={entry.nickname}>
                <span>
                  {i + 1}. {entry.nickname}
                </span>
                <span>{entry.score}</span>
              </li>
            ))}
          </ul>
        </div>
      )}
    </div>
  );
}
