import { Navigate, Route, Routes } from "react-router-dom";
import { AuthProvider, useAuth } from "./state/AuthContext";
import Login from "./pages/Login";
import Register from "./pages/Register";
import Join from "./pages/Join";
import Lobby from "./pages/Lobby";
import Play from "./pages/Play";
import Present from "./pages/Present";
import HostDashboard from "./pages/HostDashboard";
import AdminPanel from "./pages/AdminPanel";

function RequireAuth({ children }: { children: JSX.Element }) {
  const { token, ready } = useAuth();
  if (!ready) return null; // wait for the token->user hydration before deciding
  return token ? children : <Navigate to="/login" replace />;
}

// Host dashboard needs role=host or role=admin, not just "logged in" —
// registration alone only grants role=player (see AuthContext/AdminPanel).
function RequireHost({ children }: { children: JSX.Element }) {
  const { token, user, ready } = useAuth();
  if (!ready) return null;
  if (!token) return <Navigate to="/login" replace />;
  if (user && user.role !== "host" && user.role !== "admin") {
    return <Navigate to="/join" replace />;
  }
  return children;
}

function RequireAdmin({ children }: { children: JSX.Element }) {
  const { token, user, ready } = useAuth();
  if (!ready) return null;
  if (!token) return <Navigate to="/login" replace />;
  if (user && user.role !== "admin") return <Navigate to="/join" replace />;
  return children;
}

export default function App() {
  return (
    <AuthProvider>
      <Routes>
        <Route path="/login" element={<Login />} />
        <Route path="/register" element={<Register />} />
        {/* Joining is guest-first, no login required — matches the
            Kahoot-style low-friction join on mobile/TV. The server's
            /api/games/join endpoint was already unauthenticated; this
            route just needs to stop gating on RequireAuth. */}
        <Route path="/join" element={<Join />} />
        <Route path="/lobby/:gameId" element={<Lobby />} />
        <Route path="/play/:gameId" element={<Play />} />
        {/* Public big-screen view — read-only, no login, meant to be
            projected for everyone to see. See Present.tsx. */}
        <Route path="/present" element={<Present />} />
        <Route path="/present/:gameId" element={<Present />} />
        <Route
          path="/host"
          element={
            <RequireHost>
              <HostDashboard />
            </RequireHost>
          }
        />
        <Route
          path="/admin"
          element={
            <RequireAdmin>
              <AdminPanel />
            </RequireAdmin>
          }
        />
        <Route path="*" element={<Navigate to="/join" replace />} />
      </Routes>
    </AuthProvider>
  );
}
