"""
Question bank CRUD. Creating/editing is host-only; reading is host-only
too, but covers both a host's own banks (private or public) and OTHER
hosts' public banks, so public sharing is actually usable when picking a
bank to run as a game.
"""
from fastapi import APIRouter, Depends, HTTPException, status
from sqlmodel import or_, select
from sqlmodel.ext.asyncio.session import AsyncSession

from app.auth.deps import get_current_host
from app.database import get_session
from app.models.quiz import QuizBank, Question
from app.models.user import User
from app.schemas.quiz import QuizBankCreate, QuizBankOut

router = APIRouter(prefix="/api/quizzes", tags=["quizzes"])


async def _to_out(bank: QuizBank, session: AsyncSession, current_user: User) -> QuizBankOut:
    q_result = await session.exec(select(Question).where(Question.quiz_bank_id == bank.id))
    owner = await session.get(User, bank.owner_id)
    return QuizBankOut(
        id=bank.id,
        title=bank.title,
        description=bank.description,
        question_count=len(q_result.all()),
        is_public=bank.is_public,
        owner_id=bank.owner_id,
        owner_username=owner.username if owner else "unknown",
        mine=bank.owner_id == current_user.id,
    )


@router.get("/", response_model=list[QuizBankOut])
async def list_quiz_banks(
    session: AsyncSession = Depends(get_session),
    current_user: User = Depends(get_current_host),
):
    """Own banks (private + public) plus every other host's public banks."""
    result = await session.exec(
        select(QuizBank).where(
            or_(QuizBank.owner_id == current_user.id, QuizBank.is_public == True)  # noqa: E712
        )
    )
    banks = result.all()
    # TODO: this N+1-counts questions per bank; fine for scaffold, revisit later.
    return [await _to_out(bank, session, current_user) for bank in banks]


@router.post("/", response_model=QuizBankOut, status_code=status.HTTP_201_CREATED)
async def create_quiz_bank(
    payload: QuizBankCreate,
    session: AsyncSession = Depends(get_session),
    current_user: User = Depends(get_current_host),
):
    bank = QuizBank(
        title=payload.title,
        description=payload.description,
        owner_id=current_user.id,
        is_public=payload.is_public,
    )
    session.add(bank)
    await session.flush()  # get bank.id before creating questions

    for idx, q in enumerate(payload.questions):
        session.add(
            Question(
                quiz_bank_id=bank.id,
                order_index=idx,
                text=q.text,
                question_type=q.question_type,
                options=q.options,
                correct_option_index=q.correct_option_index,
                time_limit_seconds=q.time_limit_seconds,
                image_url=q.image_url,
                category=q.category,
                difficulty=q.difficulty,
            )
        )

    await session.commit()
    await session.refresh(bank)
    return await _to_out(bank, session, current_user)


@router.get("/{bank_id}", response_model=QuizBankOut)
async def get_quiz_bank(
    bank_id: int,
    session: AsyncSession = Depends(get_session),
    current_user: User = Depends(get_current_host),
):
    bank = await session.get(QuizBank, bank_id)
    if bank is None or (bank.owner_id != current_user.id and not bank.is_public):
        raise HTTPException(status.HTTP_404_NOT_FOUND, "Quiz bank not found")

    return await _to_out(bank, session, current_user)


# TODO: PUT/DELETE for quiz banks and individual questions.
