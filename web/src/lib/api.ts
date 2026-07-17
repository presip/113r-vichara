/**
 * Thin REST client for the host server. Uses the Vite dev proxy (/api)
 * by default; VITE_API_BASE_URL overrides for a standalone build.
 */
const BASE_URL = import.meta.env.VITE_API_BASE_URL ?? "";

function authHeaders(): Record<string, string> {
  const token = localStorage.getItem("vichara_token");
  return token ? { Authorization: `Bearer ${token}` } : {};
}

async function request<T>(path: string, options: RequestInit = {}): Promise<T> {
  const res = await fetch(`${BASE_URL}${path}`, {
    ...options,
    headers: {
      "Content-Type": "application/json",
      ...authHeaders(),
      ...(options.headers ?? {}),
    },
  });

  if (!res.ok) {
    const body = await res.json().catch(() => ({}));
    throw new Error(body.detail ?? `Request failed: ${res.status}`);
  }
  return res.json() as Promise<T>;
}

export interface TokenResponse {
  access_token: string;
  token_type: string;
}

export type UserRole = "player" | "host" | "admin";

export interface UserOut {
  id: number;
  username: string;
  email: string | null;
  role: UserRole;
  color: string;
  avatar_seed: string;
}

export interface RegisterInput {
  username: string;
  password: string;
  email?: string;
  color?: string;
  avatar_seed?: string;
}

export interface GameOut {
  id: number;
  pin: string;
  status: string;
  quiz_bank_id: number;
  // Only set on the join response — identifies this guest player on the
  // WebSocket handshake (?player_id=...), since guests have no JWT.
  player_id?: number | null;
  color?: string | null;
  avatar_seed?: string | null;
}

export interface JoinGameInput {
  pin: string;
  nickname: string;
  color?: string;
  avatar_seed?: string;
}

export interface QuizBankOut {
  id: number;
  title: string;
  description: string | null;
  question_count: number;
  is_public: boolean;
  owner_id: number;
  owner_username: string;
  mine: boolean;
}

export interface QuestionCreateInput {
  text: string;
  question_type?: "multiple_choice" | "true_false";
  options: string[];
  correct_option_index: number;
  time_limit_seconds?: number;
  image_url?: string | null;
  category?: string | null;
  difficulty?: string | null;
}

export interface QuizBankCreateInput {
  title: string;
  description?: string | null;
  is_public?: boolean;
  questions: QuestionCreateInput[];
}

export interface ServerInfo {
  lan_ip: string;
  port: number;
}

export interface AdminUserOut {
  id: number;
  username: string;
  email: string | null;
  role: UserRole;
  is_active: boolean;
}

export const api = {
  register: (payload: RegisterInput) =>
    request<UserOut>("/api/auth/register", {
      method: "POST",
      body: JSON.stringify(payload),
    }),

  login: (username: string, password: string) =>
    request<TokenResponse>("/api/auth/login", {
      method: "POST",
      body: JSON.stringify({ username, password }),
    }),

  me: () => request<UserOut>("/api/auth/me"),

  joinGame: (payload: JoinGameInput) =>
    request<GameOut>("/api/games/join", {
      method: "POST",
      body: JSON.stringify(payload),
    }),

  listQuizBanks: () => request<QuizBankOut[]>("/api/quizzes/"),

  createQuizBank: (payload: QuizBankCreateInput) =>
    request<QuizBankOut>("/api/quizzes/", {
      method: "POST",
      body: JSON.stringify(payload),
    }),

  createGame: (quizBankId: number) =>
    request<GameOut>("/api/games/", {
      method: "POST",
      body: JSON.stringify({ quiz_bank_id: quizBankId }),
    }),

  getGame: (gameId: number) => request<GameOut>(`/api/games/${gameId}`),

  // Unauthenticated, doesn't create a player — used by the public Present
  // (big-screen) view to resolve a PIN to a game id.
  getGameByPin: (pin: string) => request<GameOut>(`/api/games/by-pin/${pin}`),

  getServerInfo: () => request<ServerInfo>("/api/server/info"),

  // Admin-only — see server/app/api/routes/admin.py.
  listUsers: () => request<AdminUserOut[]>("/api/admin/users"),

  setUserRole: (userId: number, role: UserRole) =>
    request<AdminUserOut>(`/api/admin/users/${userId}/role`, {
      method: "POST",
      body: JSON.stringify({ role }),
    }),
};
