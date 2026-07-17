import { FormEvent, useState } from "react";
import { Link, useNavigate } from "react-router-dom";
import { useAuth } from "../state/AuthContext";
import ColorAvatarPicker from "../components/ColorAvatarPicker";
import Banner from "../components/Banner";
import { DEFAULT_COLOR } from "../lib/colors";

/**
 * Self-registration — anyone can create an account, always as a plain
 * "player" (see server/app/api/routes/auth.py). An admin has to grant
 * host access afterwards (AdminPanel.tsx) before this account can create
 * quiz banks or run games.
 */
export default function Register() {
  const { register } = useAuth();
  const navigate = useNavigate();
  const [username, setUsername] = useState("");
  const [email, setEmail] = useState("");
  const [password, setPassword] = useState("");
  const [color, setColor] = useState(DEFAULT_COLOR);
  const [avatarSeed, setAvatarSeed] = useState("");
  const [error, setError] = useState<string | null>(null);
  const [submitting, setSubmitting] = useState(false);

  async function handleSubmit(e: FormEvent) {
    e.preventDefault();
    setError(null);
    setSubmitting(true);
    try {
      await register({
        username,
        password,
        email: email || undefined,
        color,
        avatar_seed: avatarSeed || username,
      });
      navigate("/join");
    } catch (err) {
      setError(err instanceof Error ? err.message : "Registration failed");
    } finally {
      setSubmitting(false);
    }
  }

  return (
    <div className="page">
      <Banner />
      <h1>Create an account</h1>
      <form onSubmit={handleSubmit}>
        <label>
          Username
          <input value={username} onChange={(e) => setUsername(e.target.value)} required />
        </label>
        <label>
          Email (optional)
          <input type="email" value={email} onChange={(e) => setEmail(e.target.value)} />
        </label>
        <label>
          Password
          <input
            type="password"
            value={password}
            onChange={(e) => setPassword(e.target.value)}
            required
          />
        </label>

        <ColorAvatarPicker
          nameForSeeds={username}
          color={color}
          avatarSeed={avatarSeed}
          onColorChange={setColor}
          onAvatarSeedChange={setAvatarSeed}
        />

        {error && <p className="error">{error}</p>}
        <button type="submit" disabled={submitting}>
          {submitting ? "Creating account..." : "Create account"}
        </button>
      </form>
      <p className="status">
        Already have an account? <Link to="/login">Log in</Link>
      </p>
    </div>
  );
}
