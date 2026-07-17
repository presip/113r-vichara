"""
Tracks live WebSocket connections per game session (TV display, host
controller, each player — mobile or web, same connection type) and
handles broadcast/unicast. No game rules here; see game_engine.py.
"""
from collections import defaultdict

from fastapi import WebSocket

from app.ws.protocol import WsMessage


class ConnectionManager:
    def __init__(self) -> None:
        # game_id -> {connection_id: WebSocket}
        self._connections: dict[int, dict[str, WebSocket]] = defaultdict(dict)

    async def connect(self, game_id: int, connection_id: str, websocket: WebSocket) -> None:
        await websocket.accept()
        self._connections[game_id][connection_id] = websocket

    def disconnect(self, game_id: int, connection_id: str) -> None:
        self._connections[game_id].pop(connection_id, None)
        if not self._connections[game_id]:
            self._connections.pop(game_id, None)

    async def send_to(self, game_id: int, connection_id: str, message: WsMessage) -> None:
        ws = self._connections.get(game_id, {}).get(connection_id)
        if ws is None:
            return
        try:
            await ws.send_json(message.model_dump())
        except Exception:
            # Socket is dead but never went through disconnect() (tab closed,
            # network drop, React dev double-connect, etc). Drop it rather
            # than raising into whatever caller triggered this send/broadcast
            # — that caller is very often an unrelated, still-live connection
            # (e.g. someone else's join/roster broadcast), which previously
            # got its own request killed by a stale peer's dead socket.
            self.disconnect(game_id, connection_id)

    async def broadcast(self, game_id: int, message: WsMessage) -> None:
        for connection_id, ws in list(self._connections.get(game_id, {}).items()):
            try:
                await ws.send_json(message.model_dump())
            except Exception:
                self.disconnect(game_id, connection_id)


# Single process-wide instance. TODO: if the server ever runs with
# multiple workers, this needs to move to a shared broker (e.g. Redis
# pub/sub) — fine for a single-process LAN host for now.
manager = ConnectionManager()
