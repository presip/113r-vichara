"""
Single WebSocket entrypoint that every client (TV, host controller,
mobile player, web player) connects to for a given game.

Handshake identifies the connection as one of:
  - host:  ?token=<jwt>  where the decoded user matches game.host_user_id
  - player: ?player_id=<id>  returned by POST /api/games/join (guest join,
    no JWT — matches the fast Kahoot-style no-login flow on mobile/TV;
    the Web App requires login generally, but still joins a *game* via
    this same player_id today, see docs/02-functional-flow.md open Qs)
  - spectator: neither query param — read-only, receives every broadcast
    (roster, question, reveal, leaderboard, final_results) but can't
    submit answers or send host commands. This is what the public
    Present (big-screen) view connects as.

This file owns lobby bookkeeping (who's connected, roster broadcasts,
mapping each connection to a GamePlayer for the engine). Actual gameplay
(start/next_question/receive_answer/scoring) delegates entirely to
GameEngine (see app/ws/game_engine.py); errors raised there (bad state,
permission checks) get turned into an ERROR message back to the caller
rather than dropping the connection.
"""
import uuid

from fastapi import APIRouter, Depends, Query, WebSocket, WebSocketDisconnect
from sqlmodel import select
from sqlmodel.ext.asyncio.session import AsyncSession

from app.auth.security import decode_access_token
from app.database import get_session
from app.models.game import GamePlayer, GameSession
from app.ws.connection_manager import manager
from app.ws.game_engine import GameEngine, active_games
from app.ws.protocol import ClientMessageType, ServerMessageType, WsMessage

router = APIRouter()


async def _broadcast_roster(game_id: int, session: AsyncSession) -> None:
    result = await session.exec(
        select(GamePlayer).where(
            GamePlayer.game_session_id == game_id,
            GamePlayer.connected == True,  # noqa: E712 - SQLAlchemy comparison, not a Python bool check
        )
    )
    players = [
        {"nickname": p.nickname, "color": p.color, "avatar_seed": p.avatar_seed}
        for p in result.all()
    ]
    await manager.broadcast(
        game_id, WsMessage(type=ServerMessageType.LOBBY_UPDATE, payload={"players": players})
    )


@router.websocket("/ws/games/{game_id}")
async def game_socket(
    websocket: WebSocket,
    game_id: int,
    token: str | None = Query(default=None),
    player_id: int | None = Query(default=None),
    session: AsyncSession = Depends(get_session),
):
    game = await session.get(GameSession, game_id)
    if game is None:
        await websocket.close(code=4404)
        return

    is_host = False
    game_player: GamePlayer | None = None

    if token:
        user_id = decode_access_token(token)
        if user_id is not None and int(user_id) == game.host_user_id:
            is_host = True
        # TODO: a valid token that ISN'T the host currently gets no role at
        # all (not host, no game_player) — logged-in player accounts aren't
        # linked to a GamePlayer record yet since /api/games/join is
        # guest-only. Revisit once that's wired up.
    elif player_id is not None:
        game_player = await session.get(GamePlayer, player_id)
        if game_player is None or game_player.game_session_id != game_id:
            await websocket.close(code=4401)
            return

    connection_id = str(uuid.uuid4())
    await manager.connect(game_id, connection_id, websocket)
    engine = active_games.setdefault(game_id, GameEngine(game_id))

    if game_player is not None:
        game_player.connected = True
        session.add(game_player)
        await session.commit()
        engine.connection_to_player[connection_id] = game_player.id

    # Catch up whoever just connected on already-live state — applies to
    # hosts, players, AND anonymous spectators alike (e.g. the Present
    # view opened after a question already went out).
    await engine.send_catch_up(connection_id)
    await _broadcast_roster(game_id, session)

    try:
        while True:
            raw = await websocket.receive_json()
            message = WsMessage(**raw)

            try:
                if message.type == ClientMessageType.PING:
                    await manager.send_to(
                        game_id, connection_id, WsMessage(type=ServerMessageType.PONG)
                    )
                elif message.type == ClientMessageType.HOST_START:
                    if not is_host:
                        raise PermissionError("Only the host can start the game")
                    await engine.start()
                elif message.type == ClientMessageType.HOST_NEXT_QUESTION:
                    if not is_host:
                        raise PermissionError("Only the host can advance questions")
                    await engine.next_question()
                elif message.type == ClientMessageType.HOST_SKIP:
                    if not is_host:
                        raise PermissionError("Only the host can skip a question")
                    await engine.next_question()
                elif message.type == ClientMessageType.HOST_END_GAME:
                    if not is_host:
                        raise PermissionError("Only the host can end the game")
                    await engine.end_game()
                elif message.type == ClientMessageType.SUBMIT_ANSWER:
                    if game_player is None:
                        raise PermissionError("Only joined players can answer")
                    await engine.receive_answer(connection_id, message.payload.get("option_index"))
                else:
                    raise ValueError(f"Unknown message type: {message.type}")
            except NotImplementedError:
                await manager.send_to(
                    game_id,
                    connection_id,
                    WsMessage(
                        type=ServerMessageType.ERROR,
                        payload={"detail": "That part of the game engine isn't built yet."},
                    ),
                )
            except (PermissionError, ValueError) as exc:
                await manager.send_to(
                    game_id,
                    connection_id,
                    WsMessage(type=ServerMessageType.ERROR, payload={"detail": str(exc)}),
                )

    except WebSocketDisconnect:
        manager.disconnect(game_id, connection_id)
        engine.connection_to_player.pop(connection_id, None)
        if game_player is not None:
            game_player.connected = False
            session.add(game_player)
            await session.commit()
        await _broadcast_roster(game_id, session)
