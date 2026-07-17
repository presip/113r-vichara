from pydantic import BaseModel

from app.models.quiz import QuestionType


class QuestionCreate(BaseModel):
    text: str
    question_type: QuestionType = QuestionType.MULTIPLE_CHOICE
    options: list[str]
    correct_option_index: int
    time_limit_seconds: int = 20
    image_url: str | None = None
    category: str | None = None
    difficulty: str | None = None


class QuizBankCreate(BaseModel):
    title: str
    description: str | None = None
    is_public: bool = False
    questions: list[QuestionCreate] = []


class QuizBankOut(BaseModel):
    id: int
    title: str
    description: str | None
    question_count: int
    is_public: bool
    owner_id: int
    owner_username: str
    # True when the requesting user owns this bank — lets the client tell
    # "mine" apart from "someone else's public bank" without a second call.
    mine: bool
