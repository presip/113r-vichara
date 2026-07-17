from pydantic import BaseModel


class CreateGameRequest(BaseModel):
    quiz_bank_id: int


class GameOut(BaseModel):
    id: int
    pin: str
    status: str
    quiz_bank_id: int
    # Only populated by the join endpoint — the client needs this to
    # identify itself on the WebSocket handshake (?player_id=...), since
    # guest players have no JWT to authenticate with.
    player_id: int | None = None
    # Echoed back so the joining client can render its own color/avatar
    # immediately, without waiting on the next roster broadcast — matters
    # when the value was server-assigned (no color/avatar_seed sent).
    color: str | None = None
    avatar_seed: str | None = None


class JoinGameRequest(BaseModel):
    pin: str
    nickname: str  # used whether joining as guest or logged-in user
    color: str | None = None
    avatar_seed: str | None = None
