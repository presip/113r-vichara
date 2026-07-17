"""
Registration/login for hosts and for logged-in players (mobile optional,
web required). Guest join (nickname only) does NOT go through here — see
routes/games.py join endpoint.
"""
from fastapi import APIRouter, Depends, HTTPException, status
from sqlmodel import select
from sqlmodel.ext.asyncio.session import AsyncSession

from app.auth.deps import get_current_user
from app.auth.security import create_access_token, hash_password, verify_password
from app.database import get_session
from app.models.user import User
from app.schemas.auth import LoginRequest, RegisterRequest, TokenResponse, UserOut

router = APIRouter(prefix="/api/auth", tags=["auth"])


@router.post("/register", response_model=UserOut, status_code=status.HTTP_201_CREATED)
async def register(payload: RegisterRequest, session: AsyncSession = Depends(get_session)):
    existing = await session.exec(select(User).where(User.username == payload.username))
    if existing.first() is not None:
        raise HTTPException(status.HTTP_409_CONFLICT, "Username already taken")

    # TODO: enforce password strength rules
    user = User(
        username=payload.username,
        email=payload.email,
        hashed_password=hash_password(payload.password),
        **({"color": payload.color} if payload.color else {}),
        **({"avatar_seed": payload.avatar_seed} if payload.avatar_seed else {}),
    )
    session.add(user)
    await session.commit()
    await session.refresh(user)
    return UserOut(
        id=user.id,
        username=user.username,
        email=user.email,
        role=user.role,
        color=user.color,
        avatar_seed=user.avatar_seed,
    )


@router.post("/login", response_model=TokenResponse)
async def login(payload: LoginRequest, session: AsyncSession = Depends(get_session)):
    result = await session.exec(select(User).where(User.username == payload.username))
    user = result.first()
    if user is None or not verify_password(payload.password, user.hashed_password):
        raise HTTPException(status.HTTP_401_UNAUTHORIZED, "Invalid username or password")

    token = create_access_token(subject=str(user.id))
    return TokenResponse(access_token=token)


@router.get("/me", response_model=UserOut)
async def me(current_user: User = Depends(get_current_user)):
    return UserOut(
        id=current_user.id,
        username=current_user.username,
        email=current_user.email,
        role=current_user.role,
        color=current_user.color,
        avatar_seed=current_user.avatar_seed,
    )
