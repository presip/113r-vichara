"""
Live/finished game session state. GamePlayer covers BOTH guest
(nickname-only) and logged-in players — user_id is nullable for guests.
"""
from datetime import datetime, timezone
from enum import Enum
from typing import Optional

from sqlalchemy import Column, DateTime
from sqlmodel import SQLModel, Field


class GameStatus(str, Enum):
    LOBBY = "lobby"
    QUESTION_ACTIVE = "question_active"
    ANSWERS_LOCKED = "answers_locked"
    REVEAL = "reveal"
    LEADERBOARD = "leaderboard"
    FINISHED = "finished"


class GameSession(SQLModel, table=True):
    id: Optional[int] = Field(default=None, primary_key=True)
    pin: str = Field(index=True, unique=True)  # 6-digit join code
    quiz_bank_id: int = Field(foreign_key="quizbank.id")
    host_user_id: int = Field(foreign_key="user.id")
    status: GameStatus = Field(default=GameStatus.LOBBY)
    current_question_index: int = Field(default=-1)
    created_at: datetime = Field(
        default_factory=lambda: datetime.now(timezone.utc),
        sa_column=Column(DateTime(timezone=True)),
    )
    finished_at: Optional[datetime] = Field(
        default=None, sa_column=Column(DateTime(timezone=True))
    )


class GamePlayer(SQLModel, table=True):
    id: Optional[int] = Field(default=None, primary_key=True)
    game_session_id: int = Field(foreign_key="gamesession.id")
    user_id: Optional[int] = Field(default=None, foreign_key="user.id")  # null = guest
    nickname: str
    # Copied in at join time from the logged-in user's profile, or chosen
    # directly by a guest — either way, GamePlayer owns its own copy so the
    # engine/roster never needs to join back to User for guests (who have
    # none) or worry about a user changing their profile mid-game.
    color: str = Field(default="#5865f2")
    avatar_seed: str = Field(default="vichara")
    joined_at: datetime = Field(
        default_factory=lambda: datetime.now(timezone.utc),
        sa_column=Column(DateTime(timezone=True)),
    )
    total_score: int = Field(default=0)
    # False until the player actually opens the game WebSocket — joining
    # via REST alone just reserves the nickname, it doesn't mean they're
    # live in the lobby yet.
    connected: bool = Field(default=False)


class PlayerAnswer(SQLModel, table=True):
    id: Optional[int] = Field(default=None, primary_key=True)
    game_session_id: int = Field(foreign_key="gamesession.id")
    game_player_id: int = Field(foreign_key="gameplayer.id")
    question_id: int = Field(foreign_key="question.id")
    selected_option_index: Optional[int] = None
    is_correct: bool = Field(default=False)
    response_time_ms: Optional[int] = None
    points_awarded: int = Field(default=0)
    answered_at: datetime = Field(
        default_factory=lambda: datetime.now(timezone.utc),
        sa_column=Column(DateTime(timezone=True)),
    )
