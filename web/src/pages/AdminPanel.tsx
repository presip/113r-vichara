import { useEffect, useState } from "react";
import { AdminUserOut, api, UserRole } from "../lib/api";
import { useAuth } from "../state/AuthContext";
import Banner from "../components/Banner";

const ROLES: UserRole[] = ["player", "host", "admin"];

/**
 * Admin-only: grant/revoke host access. Everyone self-registers as a
 * plain player (server/app/api/routes/auth.py) — this is the only in-app
 * way anyone becomes a host (or another admin). See
 * server/app/api/routes/admin.py for the endpoints this calls.
 */
export default function AdminPanel() {
  const { user } = useAuth();
  const [users, setUsers] = useState<AdminUserOut[]>([]);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);
  const [updatingId, setUpdatingId] = useState<number | null>(null);

  async function refresh() {
    setLoading(true);
    setError(null);
    try {
      setUsers(await api.listUsers());
    } catch (err) {
      setError(err instanceof Error ? err.message : "Could not load users");
    } finally {
      setLoading(false);
    }
  }

  useEffect(() => {
    refresh();
  }, []);

  async function handleRoleChange(userId: number, role: UserRole) {
    setUpdatingId(userId);
    setError(null);
    try {
      await api.setUserRole(userId, role);
      await refresh();
    } catch (err) {
      setError(err instanceof Error ? err.message : "Could not update role");
    } finally {
      setUpdatingId(null);
    }
  }

  return (
    <div className="page admin-panel">
      <Banner />
      <h1>Admin</h1>
      <p className="status">Signed in as {user?.username}</p>
      {loading && <p className="status">Loading...</p>}
      {error && <p className="error">{error}</p>}
      <ul className="bank-list">
        {users.map((u) => (
          <li key={u.id}>
            <span>
              {u.username} {u.email ? `(${u.email})` : ""}
            </span>
            <select
              value={u.role}
              disabled={updatingId === u.id || u.id === user?.id}
              onChange={(e) => handleRoleChange(u.id, e.target.value as UserRole)}
            >
              {ROLES.map((r) => (
                <option key={r} value={r}>
                  {r}
                </option>
              ))}
            </select>
          </li>
        ))}
      </ul>
    </div>
  );
}
