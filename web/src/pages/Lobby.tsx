import { useEffect, useState } from "react";
import { useLocation, useNavigate, useParams } from "react-router-dom";
import { connectToGame, ServerMessage } from "../lib/ws";
import { avatarDataUri } from "../lib/avatar";
import Banner from "../components/Banner";

interface LobbyLocationState {
  playerId?: number;
}

interface RosterPlayer {
  nickname: string;
  color: string;
  avatar_seed: string;
}

/**
 * Waiting room after joining: shows other players as they connect (via
 * lobby_update broadcasts) until the host starts the game, at which
 * point the first `question` broadcast sends this straight to
 * /play/:gameId (carrying playerId forward the same way Join.tsx handed
 * it to us).
 *
 * Identifies itself to the server as a guest player via playerId (handed
 * off from Join.tsx through router state), not a JWT — matches the
 * no-login guest join flow.
 */
export default function Lobby() {
  const { gameId } = useParams();
  const location = useLocation();
  const navigate = useNavigate();
  const playerId = (location.state as LobbyLocationState | null)?.playerId;

  const [players, setPlayers] = useState<RosterPlayer[]>([]);
  const [status, setStatus] = useState("connecting");
  const [error, setError] = useState<string | null>(null);

  useEffect(() => {
    if (!gameId) return;

    const socket = connectToGame(
      Number(gameId),
      (msg: ServerMessage) => {
        if (msg.type === "lobby_update") {
          setPlayers((msg.payload.players as RosterPlayer[]) ?? []);
        } else if (msg.type === "error") {
          setError((msg.payload.detail as string) ?? "Something went wrong");
        } else if (msg.type === "question") {
          navigate(`/play/${gameId}`, { state: { playerId } });
        }
      },
      { playerId },
    );

    socket.onopen = () => setStatus("connected");
    socket.onclose = () => setStatus("disconnected");

    return () => socket.close();
  }, [gameId, playerId, navigate]);

  return (
    <div className="page">
      <Banner />
      <h1>Waiting for host to start...</h1>
      <p className="status">{status}</p>
      {error && <p className="error">{error}</p>}
      <ul className="bank-list roster-list">
        {players.map((p) => (
          <li key={p.nickname} style={{ borderLeft: `4px solid ${p.color}` }}>
            <img className="avatar-small" src={avatarDataUri(p.avatar_seed)} alt="" />
            <span>{p.nickname}</span>
          </li>
        ))}
      </ul>
    </div>
  );
}
