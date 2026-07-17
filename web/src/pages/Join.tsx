import { FormEvent, useState } from "react";
import { Link, useNavigate, useSearchParams } from "react-router-dom";
import { api } from "../lib/api";
import { useAuth } from "../state/AuthContext";
import ColorAvatarPicker from "../components/ColorAvatarPicker";
import Banner from "../components/Banner";
import { DEFAULT_COLOR } from "../lib/colors";

/**
 * PIN entry. No login required — guest nickname join, same as mobile/TV.
 * A QR code scanned from the TV app should deep-link here with
 * ?pin=123456 pre-filled; this also covers manual entry as a fallback.
 *
 * Logged-in users get their profile color/avatar pre-filled (still
 * editable per-game); guests pick fresh ones via the same picker.
 */
export default function Join() {
  const { user, logout } = useAuth();
  const [searchParams] = useSearchParams();
  const navigate = useNavigate();
  const [pin, setPin] = useState(searchParams.get("pin") ?? "");
  const [nickname, setNickname] = useState(user?.username ?? "");
  const [color, setColor] = useState(user?.color ?? DEFAULT_COLOR);
  const [avatarSeed, setAvatarSeed] = useState(user?.avatar_seed ?? "");
  const [error, setError] = useState<string | null>(null);

  async function handleSubmit(e: FormEvent) {
    e.preventDefault();
    setError(null);
    try {
      const game = await api.joinGame({
        pin,
        nickname,
        color,
        avatar_seed: avatarSeed || nickname,
      });
      navigate(`/lobby/${game.id}`, { state: { playerId: game.player_id } });
    } catch (err) {
      setError(err instanceof Error ? err.message : "Could not join game");
    }
  }

  return (
    <div className="page">
      <Banner />
      <h1>Join a game</h1>
      <form onSubmit={handleSubmit}>
        <label>
          Game PIN
          <input
            value={pin}
            onChange={(e) => setPin(e.target.value)}
            inputMode="numeric"
            maxLength={6}
            required
          />
        </label>
        <label>
          Nickname
          <input value={nickname} onChange={(e) => setNickname(e.target.value)} required />
        </label>

        <ColorAvatarPicker
          nameForSeeds={nickname}
          color={color}
          avatarSeed={avatarSeed}
          onColorChange={setColor}
          onAvatarSeedChange={setAvatarSeed}
        />

        {error && <p className="error">{error}</p>}
        <button type="submit">Join</button>
      </form>

      {user ? (
        <div className="status">
          <p>
            Signed in as {user.username} ({user.role})
          </p>
          {(user.role === "host" || user.role === "admin") && (
            <p>
              <Link to="/host">Host Dashboard</Link>
            </p>
          )}
          {user.role === "admin" && (
            <p>
              <Link to="/admin">Admin panel</Link>
            </p>
          )}
          <button type="button" onClick={logout}>
            Log out
          </button>
        </div>
      ) : (
        <p className="status">
          Hosting a game? <Link to="/login">Log in</Link> or{" "}
          <Link to="/register">create an account</Link>.
        </p>
      )}
    </div>
  );
}
