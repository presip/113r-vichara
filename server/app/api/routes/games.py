"""
Game session lifecycle over REST: host creates a session (gets a PIN),
players join a lobby by PIN (guest nickname or logged-in). Once a game
is running, all realtime traffic moves to the WebSocket endpoint in
app/ws — these routes only cover setup/join, not gameplay itself.
"""
import random

from fastapi import APIRouter, Depends, HTTPException, status
from sqlmodel import select
from sqlmodel.ext.asyncio.session import AsyncSession

from app.auth.deps import get_current_host
from app.database import get_session
from app.models.game import GamePlayer, GameSession, GameStatus
from app.models.quiz import QuizBank
from app.models.user import User
from app.schemas.game import CreateGameRequest, GameOut, JoinGameRequest

# Guests picking their own color/avatar (Join.tsx) always send one, but
# fall back gracefully for anything hitting this endpoint directly (/docs,
# older clients, native apps not yet updated).
_DEFAULT_COLORS = ["#e74c3c", "#3498db", "#f1c40f", "#2ecc71", "#9b59b6", "#e67e22", "#1abc9c", "#fd79a8"]

router = APIRouter(prefix="/api/games", tags=["games"])


def _generate_pin() -> str:
    # TODO: retry-on-collision against active sessions before returning.
    return f"{random.randint(0, 999999):06d}"


@router.post("/", response_model=GameOut, status_code=status.HTTP_201_CREATED)
async def create_game(
    payload: CreateGameRequest,
    session: AsyncSession = Depends(get_session),
    current_user: User = Depends(get_current_host),
):
    bank = await session.get(QuizBank, payload.quiz_bank_id)
    # Any host can start a game from their own bank OR someone else's
    # public bank — that's the whole point of marking a bank public.
    if bank is None or (bank.owner_id != current_user.id and not bank.is_public):
        raise HTTPException(status.HTTP_404_NOT_FOUND, "Quiz bank not found")

    game = GameSession(
        pin=_generate_pin(),
        quiz_bank_id=bank.id,
        host_user_id=current_user.id,
        status=GameStatus.LOBBY,
    )
    session.add(game)
    await session.commit()
    await session.refresh(game)
    return GameOut(id=game.id, pin=game.pin, status=game.status, quiz_bank_id=game.quiz_bank_id)


@router.post("/join", response_model=GameOut)
async def join_game(payload: JoinGameRequest, session: AsyncSession = Depends(get_session)):
    """
    Guest join: no auth required, just a PIN + nickname. Logged-in players
    (mobile optional, web) should attach their bearer token separately so
    the WebSocket handshake can associate the GamePlayer with a User —
    see app/ws for that flow. Kept unauthenticated here to preserve the
    fast, no-login guest join Kahoot-style UX.
    """
    result = await session.exec(select(GameSession).where(GameSession.pin == payload.pin))
    game = result.first()
    if game is None:
        raise HTTPException(status.HTTP_404_NOT_FOUND, "No game found for that PIN")
    if game.status != GameStatus.LOBBY:
        raise HTTPException(status.HTTP_409_CONFLICT, "Game has already started")

    # TODO: reject duplicate nicknames within the same session (or suffix them).
    player = GamePlayer(
        game_session_id=game.id,
        nickname=payload.nickname,
        color=payload.color or random.choice(_DEFAULT_COLORS),
        avatar_seed=payload.avatar_seed or payload.nickname,
    )
    session.add(player)
    await session.commit()
    await session.refresh(player)

    return GameOut(
        id=game.id,
        pin=game.pin,
        status=game.status,
        quiz_bank_id=game.quiz_bank_id,
        player_id=player.id,
        color=player.color,
        avatar_seed=player.avatar_seed,
    )


@router.get("/by-pin/{pin}", response_model=GameOut)
async def get_game_by_pin(pin: str, session: AsyncSession = Depends(get_session)):
    """
    Unauthenticated, no-player-created lookup — lets the public Present
    (big-screen) view resolve a PIN to a game id without going through
    the player-join flow, the same way a TV app would.
    """
    result = await session.exec(select(GameSession).where(GameSession.pin == pin))
    game = result.first()
    if game is None:
        raise HTTPException(status.HTTP_404_NOT_FOUND, "No game found for that PIN")
    return GameOut(id=game.id, pin=game.pin, status=game.status, quiz_bank_id=game.quiz_bank_id)


@router.get("/{game_id}", response_model=GameOut)
async def get_game(game_id: int, session: AsyncSession = Depends(get_session)):
    game = await session.get(GameSession, game_id)
    if game is None:
        raise HTTPException(status.HTTP_404_NOT_FOUND, "Game not found")
    return GameOut(id=game.id, pin=game.pin, status=game.status, quiz_bank_id=game.quiz_bank_id)


# TODO: host-only "start game" / "next question" / "end game" actions —
# likely belong on the WebSocket protocol (app/ws/game_engine.py) rather
# than REST, since they mutate live state that all clients must see
# immediately.
