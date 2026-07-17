import { createContext, useContext, useState, useCallback, useEffect, ReactNode } from "react";
import { api, RegisterInput, UserOut } from "../lib/api";

interface AuthState {
  user: UserOut | null;
  token: string | null;
  // True until the initial /api/auth/me lookup (for a token restored from
  // localStorage on page load) has settled — role-gated routes should wait
  // on this rather than redirecting while `user` is still null but a valid
  // token/role is on its way.
  ready: boolean;
  login: (username: string, password: string) => Promise<void>;
  register: (payload: RegisterInput) => Promise<void>;
  logout: () => void;
}

const AuthContext = createContext<AuthState | undefined>(undefined);

export function AuthProvider({ children }: { children: ReactNode }) {
  const [token, setToken] = useState<string | null>(() => localStorage.getItem("vichara_token"));
  const [user, setUser] = useState<UserOut | null>(null);
  const [ready, setReady] = useState(false);

  // Hydrate `user` from an existing token on first load (e.g. after a
  // refresh) — without this, role-gated routes (host/admin) would see
  // `user === null` forever even though the token is still valid.
  useEffect(() => {
    if (!token) {
      setReady(true);
      return;
    }
    api
      .me()
      .then(setUser)
      .catch(() => {
        localStorage.removeItem("vichara_token");
        setToken(null);
      })
      .finally(() => setReady(true));
    // Intentionally only runs once per token value, not on every render.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [token]);

  const login = useCallback(async (username: string, password: string) => {
    const { access_token } = await api.login(username, password);
    localStorage.setItem("vichara_token", access_token);
    setToken(access_token);
    const me = await api.me();
    setUser(me);
  }, []);

  // Self-registration always creates a plain "player" account — an admin
  // has to explicitly grant host access afterwards (see AdminPanel.tsx).
  // Logs the new account straight in rather than bouncing to /login.
  const register = useCallback(
    async (payload: RegisterInput) => {
      await api.register(payload);
      await login(payload.username, payload.password);
    },
    [login],
  );

  const logout = useCallback(() => {
    localStorage.removeItem("vichara_token");
    setToken(null);
    setUser(null);
  }, []);

  return (
    <AuthContext.Provider value={{ user, token, ready, login, register, logout }}>
      {children}
    </AuthContext.Provider>
  );
}

export function useAuth(): AuthState {
  const ctx = useContext(AuthContext);
  if (!ctx) throw new Error("useAuth must be used within AuthProvider");
  return ctx;
}
