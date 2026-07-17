"""
Question bank content model. A QuizBank is a named set of reasoning
Questions that a host can run as a game.
"""
from datetime import datetime, timezone
from enum import Enum
from typing import Optional

from sqlalchemy import DateTime
from sqlmodel import SQLModel, Field, JSON, Column


class QuestionType(str, Enum):
    MULTIPLE_CHOICE = "multiple_choice"
    TRUE_FALSE = "true_false"


class QuizBank(SQLModel, table=True):
    id: Optional[int] = Field(default=None, primary_key=True)
    title: str
    description: Optional[str] = None
    owner_id: int = Field(foreign_key="user.id")
    # Private (default) = only the owning host can see/use it. Public =
    # any host can browse it and start a game from it (read-only to
    # everyone but the owner — no shared editing).
    is_public: bool = Field(default=False)
    created_at: datetime = Field(
        default_factory=lambda: datetime.now(timezone.utc),
        sa_column=Column(DateTime(timezone=True)),
    )


class Question(SQLModel, table=True):
    id: Optional[int] = Field(default=None, primary_key=True)
    quiz_bank_id: int = Field(foreign_key="quizbank.id")
    order_index: int = Field(default=0)
    text: str
    question_type: QuestionType = Field(default=QuestionType.MULTIPLE_CHOICE)
    # List[str], e.g. ["Option A", "Option B", "Option C", "Option D"]
    options: list[str] = Field(default_factory=list, sa_column=Column(JSON))
    correct_option_index: int
    time_limit_seconds: int = Field(default=20)
    image_url: Optional[str] = None
    category: Optional[str] = Field(default=None, index=True)
    difficulty: Optional[str] = Field(default=None, index=True)
