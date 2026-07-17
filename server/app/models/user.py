"""
Accounts table. Backs login for the Web App and optional login on
mobile/TV. Guest players (nickname-only, no account) are NOT stored here —
see GamePlayer in models/game.py.
"""
from datetime import datetime, timezone
from enum import Enum
from typing import Optional

from sqlalchemy import Column, DateTime
from sqlmodel import SQLModel, Field


class UserRole(str, Enum):
    HOST = "host"
    PLAYER = "player"
    ADMIN = "admin"


class User(SQLModel, table=True):
    id: Optional[int] = Field(default=None, primary_key=True)
    username: str = Field(index=True, unique=True)
    email: Optional[str] = Field(default=None, index=True, unique=True)
    hashed_password: str
    role: UserRole = Field(default=UserRole.PLAYER)
    # Hex color (e.g. "#e74c3c") picked at registration — used to color-code
    # this user's roster/leaderboard rows wherever they show up as a player.
    color: str = Field(default="#5865f2")
    # Seed string fed into the DiceBear avatar generator on the client
    # (bundled offline, see web/src/lib/avatar.ts) — not a URL/image, just
    # an identifier the client turns into a deterministic SVG.
    avatar_seed: str = Field(default="vichara")
    # timezone=True -> Postgres TIMESTAMPTZ, matching the tz-aware
    # datetime.now(timezone.utc) values this app writes everywhere.
    created_at: datetime = Field(
        default_factory=lambda: datetime.now(timezone.utc),
        sa_column=Column(DateTime(timezone=True)),
    )
    is_active: bool = Field(default=True)
