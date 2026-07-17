/**
 * WebSocket client for live gameplay — mirrors the server's protocol in
 * server/app/ws/protocol.py. Kept deliberately dumb: it just ships
 * messages and hands parsed ones to a listener; game-state handling
 * lives in the page components (or a future shared context).
 */
export type ServerMessage = { type: string; payload: Record<string, unknown> };

export interface GameSocketAuth {
  // Host (or, once wired up server-side, a logged-in player): JWT.
  token?: string;
  // Guest player, returned by api.joinGame() — mutually exclusive with token.
  playerId?: number;
}

export function connectToGame(
  gameId: number,
  onMessage: (msg: ServerMessage) => void,
  auth: GameSocketAuth = {},
): WebSocket {
  const proto = window.location.protocol === "https:" ? "wss" : "ws";
  const host = import.meta.env.VITE_API_BASE_URL
    ? new URL(import.meta.env.VITE_API_BASE_URL).host
    : window.location.host;

  const url = new URL(`${proto}://${host}/ws/games/${gameId}`);
  if (auth.token) url.searchParams.set("token", auth.token);
  if (auth.playerId != null) url.searchParams.set("player_id", String(auth.playerId));

  const socket = new WebSocket(url.toString());
  socket.onmessage = (event) => {
    try {
      onMessage(JSON.parse(event.data));
    } catch {
      // TODO: surface malformed-message errors somewhere visible in dev
    }
  };
  return socket;
}

export function sendMessage(socket: WebSocket, type: string, payload: Record<string, unknown> = {}) {
  socket.send(JSON.stringify({ type, payload }));
}
