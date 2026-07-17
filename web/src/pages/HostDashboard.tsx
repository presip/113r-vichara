import { FormEvent, useEffect, useState } from "react";
import { Link } from "react-router-dom";
import { api, GameOut, QuestionCreateInput, QuizBankOut } from "../lib/api";
import { connectToGame, sendMessage, ServerMessage } from "../lib/ws";
import { getShareableBaseUrl } from "../lib/shareUrl";
import { avatarDataUri } from "../lib/avatar";
import { useAuth } from "../state/AuthContext";
import Banner from "../components/Banner";

const EMPTY_QUESTION = (): QuestionCreateInput => ({
  text: "",
  question_type: "multiple_choice",
  options: ["", "", "", ""],
  correct_option_index: 0,
  time_limit_seconds: 20,
});

type GamePhase = "lobby" | "question" | "reveal" | "leaderboard" | "finished";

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

/**
 * Host landing page: create a reasoning question bank, then turn it into
 * a live game (server hands back a 6-digit PIN). Players join that PIN
 * via the /join page — see docs/02-functional-flow.md for the full loop.
 *
 * There's no TV app yet, so this page doubles as the "presenter" screen:
 * once Start Game is clicked, it shows the live question, the reveal +
 * distribution, and the leaderboard as the server pushes them, with
 * Next Question / End Game controls.
 */
export default function HostDashboard() {
  const { user, logout, token } = useAuth();

  const [banks, setBanks] = useState<QuizBankOut[]>([]);
  const [loadingBanks, setLoadingBanks] = useState(true);
  const [listError, setListError] = useState<string | null>(null);

  const [title, setTitle] = useState("");
  const [description, setDescription] = useState("");
  const [isPublic, setIsPublic] = useState(false);
  const [questions, setQuestions] = useState<QuestionCreateInput[]>([EMPTY_QUESTION()]);
  const [creating, setCreating] = useState(false);
  const [createError, setCreateError] = useState<string | null>(null);

  const [activeGame, setActiveGame] = useState<GameOut | null>(null);
  const [gameError, setGameError] = useState<string | null>(null);
  const [roster, setRoster] = useState<RosterPlayer[]>([]);
  const [socket, setSocket] = useState<WebSocket | null>(null);
  const [wsStatus, setWsStatus] = useState<"connecting" | "connected" | "disconnected">(
    "connecting",
  );

  const [phase, setPhase] = useState<GamePhase>("lobby");
  const [currentQuestion, setCurrentQuestion] = useState<QuestionPayload | null>(null);
  const [reveal, setReveal] = useState<RevealPayload | null>(null);
  const [leaderboard, setLeaderboard] = useState<LeaderboardEntry[]>([]);
  const [finalStandings, setFinalStandings] = useState<LeaderboardEntry[]>([]);

  // window.location.origin is wrong for links meant for OTHER devices —
  // it's `localhost` if that's how the host reached their own dashboard.
  // Swap in the server-reported LAN IP once it's fetched.
  const [shareBase, setShareBase] = useState(window.location.origin);
  useEffect(() => {
    getShareableBaseUrl().then(setShareBase);
  }, []);

  // Host connects to the same WebSocket every player uses, authenticated
  // by JWT rather than a player_id — the server checks the token's user
  // against game.host_user_id to grant host-only actions.
  useEffect(() => {
    if (!activeGame || !token) return;

    setWsStatus("connecting");
    const ws = connectToGame(
      activeGame.id,
      (msg: ServerMessage) => {
        if (msg.type === "lobby_update") {
          setRoster((msg.payload.players as RosterPlayer[]) ?? []);
        } else if (msg.type === "question") {
          setPhase("question");
          setCurrentQuestion(msg.payload as unknown as QuestionPayload);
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
        } else if (msg.type === "error") {
          setGameError((msg.payload.detail as string) ?? "Game engine error");
        }
      },
      { token },
    );

    ws.onopen = () => setWsStatus("connected");
    ws.onclose = () => setWsStatus("disconnected");
    setSocket(ws);

    return () => ws.close();
  }, [activeGame?.id, token]);

  function handleStartGame() {
    if (!socket) return;
    setGameError(null);
    sendMessage(socket, "host_start");
  }

  function handleNextQuestion() {
    if (!socket) return;
    setGameError(null);
    sendMessage(socket, "host_next_question");
  }

  function handleEndGame() {
    if (!socket) return;
    setGameError(null);
    sendMessage(socket, "host_end_game");
  }

  async function refreshBanks() {
    setLoadingBanks(true);
    setListError(null);
    try {
      setBanks(await api.listQuizBanks());
    } catch (err) {
      setListError(err instanceof Error ? err.message : "Could not load quiz banks");
    } finally {
      setLoadingBanks(false);
    }
  }

  useEffect(() => {
    refreshBanks();
  }, []);

  function updateQuestion(index: number, patch: Partial<QuestionCreateInput>) {
    setQuestions((prev) => prev.map((q, i) => (i === index ? { ...q, ...patch } : q)));
  }

  function updateOption(qIndex: number, oIndex: number, value: string) {
    setQuestions((prev) =>
      prev.map((q, i) => {
        if (i !== qIndex) return q;
        const options = [...q.options];
        options[oIndex] = value;
        return { ...q, options };
      }),
    );
  }

  function addQuestion() {
    setQuestions((prev) => [...prev, EMPTY_QUESTION()]);
  }

  function removeQuestion(index: number) {
    setQuestions((prev) => prev.filter((_, i) => i !== index));
  }

  async function handleCreateBank(e: FormEvent) {
    e.preventDefault();
    setCreateError(null);
    setCreating(true);
    try {
      await api.createQuizBank({
        title,
        description: description || null,
        is_public: isPublic,
        questions,
      });
      setTitle("");
      setDescription("");
      setIsPublic(false);
      setQuestions([EMPTY_QUESTION()]);
      await refreshBanks();
    } catch (err) {
      setCreateError(err instanceof Error ? err.message : "Could not create quiz bank");
    } finally {
      setCreating(false);
    }
  }

  async function handleCreateGame(bankId: number) {
    setGameError(null);
    setActiveGame(null);
    setRoster([]);
    setPhase("lobby");
    setCurrentQuestion(null);
    setReveal(null);
    setLeaderboard([]);
    setFinalStandings([]);
    socket?.close();
    try {
      setActiveGame(await api.createGame(bankId));
    } catch (err) {
      setGameError(err instanceof Error ? err.message : "Could not create game");
    }
  }

  const joinUrl = activeGame ? `${shareBase}/join?pin=${activeGame.pin}` : null;
  const presentUrl = activeGame ? `${shareBase}/present/${activeGame.id}` : null;
  const myBanks = banks.filter((b) => b.mine);
  const publicBanks = banks.filter((b) => !b.mine);

  return (
    <div className="page host-dashboard">
      <Banner />
      <h1>Host Dashboard</h1>
      <p>
        Signed in as {user?.username} ({user?.role})
      </p>
      <p className="status">
        <Link to="/join">Join page</Link>
        {user?.role === "admin" && (
          <>
            {" · "}
            <Link to="/admin">Admin panel</Link>
          </>
        )}
      </p>
      <button onClick={logout}>Log out</button>

      {activeGame && (
        <div className="pin-banner">
          <p>Game PIN</p>
          <p className="pin">{activeGame.pin}</p>
          <p className="status">
            Phase: {phase} · connection: {wsStatus}
          </p>
          {joinUrl && phase === "lobby" && <p className="join-url">{joinUrl}</p>}
          {/* TODO: render this as an actual QR code once a QR lib is picked. */}
          {presentUrl && (
            <p>
              <a href={presentUrl} target="_blank" rel="noreferrer">
                Open presenter view (for a shared/projected screen)
              </a>
            </p>
          )}

          {phase === "lobby" && (
            <>
              <h3>Lobby ({roster.length} joined)</h3>
              <ul className="bank-list roster-list">
                {roster.map((p) => (
                  <li key={p.nickname} style={{ borderLeft: `4px solid ${p.color}` }}>
                    <img className="avatar-small" src={avatarDataUri(p.avatar_seed)} alt="" />
                    <span>{p.nickname}</span>
                  </li>
                ))}
                {roster.length === 0 && (
                  <li className="status">Waiting for players to join...</li>
                )}
              </ul>
              <button onClick={handleStartGame} disabled={wsStatus !== "connected"}>
                Start Game
              </button>
            </>
          )}

          {phase === "question" && currentQuestion && (
            <>
              <h3>
                Question {currentQuestion.question_index + 1} / {currentQuestion.total_questions}
              </h3>
              <p className="question-text">{currentQuestion.text}</p>
              <ul className="bank-list">
                {currentQuestion.options.map((opt, i) => (
                  <li key={i}>
                    <span>{opt}</span>
                  </li>
                ))}
              </ul>
              <p className="status">Time limit: {currentQuestion.time_limit_seconds}s</p>
            </>
          )}

          {(phase === "reveal" || phase === "leaderboard") && (
            <>
              {reveal && currentQuestion && (
                <>
                  <h3>Correct answer: {currentQuestion.options[reveal.correct_option_index]}</h3>
                  <ul className="bank-list">
                    {currentQuestion.options.map((opt, i) => (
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
                  <h3>Leaderboard</h3>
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
                  <button onClick={handleNextQuestion}>Next Question</button>
                </>
              )}
              <button onClick={handleEndGame}>End Game</button>
            </>
          )}

          {phase === "finished" && (
            <>
              <h3>Final standings</h3>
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
        </div>
      )}
      {gameError && <p className="error">{gameError}</p>}

      <h2>Your quiz banks</h2>
      {loadingBanks && <p className="status">Loading...</p>}
      {listError && <p className="error">{listError}</p>}
      <ul className="bank-list">
        {myBanks.map((bank) => (
          <li key={bank.id}>
            <span>
              {bank.title} ({bank.question_count} question{bank.question_count === 1 ? "" : "s"})
              {bank.is_public && <span className="badge">public</span>}
            </span>
            <button onClick={() => handleCreateGame(bank.id)}>Create Game</button>
          </li>
        ))}
        {!loadingBanks && myBanks.length === 0 && <li className="status">No quiz banks yet.</li>}
      </ul>

      <h2>Public quiz banks (from other hosts)</h2>
      <ul className="bank-list">
        {publicBanks.map((bank) => (
          <li key={bank.id}>
            <span>
              {bank.title} ({bank.question_count} question{bank.question_count === 1 ? "" : "s"}) —
              by {bank.owner_username}
            </span>
            <button onClick={() => handleCreateGame(bank.id)}>Create Game</button>
          </li>
        ))}
        {!loadingBanks && publicBanks.length === 0 && (
          <li className="status">No public banks shared yet.</li>
        )}
      </ul>

      <h2>New quiz bank</h2>
      <form onSubmit={handleCreateBank} className="quiz-form">
        <label>
          Title
          <input value={title} onChange={(e) => setTitle(e.target.value)} required />
        </label>
        <label>
          Description
          <input value={description} onChange={(e) => setDescription(e.target.value)} />
        </label>
        <label className="checkbox-label">
          <input
            type="checkbox"
            checked={isPublic}
            onChange={(e) => setIsPublic(e.target.checked)}
          />
          Make public (any host can see and run this bank)
        </label>

        {questions.map((q, qIndex) => (
          <fieldset key={qIndex} className="question-fieldset">
            <legend>Question {qIndex + 1}</legend>
            <label>
              Text
              <input
                value={q.text}
                onChange={(e) => updateQuestion(qIndex, { text: e.target.value })}
                required
              />
            </label>
            {q.options.map((opt, oIndex) => (
              <label key={oIndex}>
                Option {oIndex + 1}
                <input
                  value={opt}
                  onChange={(e) => updateOption(qIndex, oIndex, e.target.value)}
                  required
                />
              </label>
            ))}
            <label>
              Correct option
              <select
                value={q.correct_option_index}
                onChange={(e) =>
                  updateQuestion(qIndex, { correct_option_index: Number(e.target.value) })
                }
              >
                {q.options.map((_, oIndex) => (
                  <option key={oIndex} value={oIndex}>
                    Option {oIndex + 1}
                  </option>
                ))}
              </select>
            </label>
            <label>
              Time limit (seconds)
              <input
                type="number"
                min={5}
                max={120}
                value={q.time_limit_seconds}
                onChange={(e) =>
                  updateQuestion(qIndex, { time_limit_seconds: Number(e.target.value) })
                }
              />
            </label>
            {questions.length > 1 && (
              <button type="button" onClick={() => removeQuestion(qIndex)}>
                Remove question
              </button>
            )}
          </fieldset>
        ))}

        <button type="button" onClick={addQuestion}>
          Add question
        </button>
        {createError && <p className="error">{createError}</p>}
        <button type="submit" disabled={creating}>
          {creating ? "Creating..." : "Create quiz bank"}
        </button>
      </form>
    </div>
  );
}
