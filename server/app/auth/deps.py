"""
FastAPI dependencies for pulling the current user off a bearer token.
Used by REST routes that require login (host actions, web player login)
and by the WebSocket handshake for authenticated players.
"""
from fastapi import Depends, HTTPException, status
from fastapi.security import OAuth2PasswordBearer
from sqlmodel.ext.asyncio.session import AsyncSession

from app.auth.security import decode_access_token
from app.database import get_session
from app.models.user import User, UserRole

oauth2_scheme = OAuth2PasswordBearer(tokenUrl="/api/auth/login")


async def get_current_user(
    token: str = Depends(oauth2_scheme),
    session: AsyncSession = Depends(get_session),
) -> User:
    user_id = decode_access_token(token)
    if user_id is None:
        raise HTTPException(status.HTTP_401_UNAUTHORIZED, "Invalid or expired token")

    user = await session.get(User, int(user_id))
    if user is None or not user.is_active:
        raise HTTPException(status.HTTP_401_UNAUTHORIZED, "User not found or inactive")
    return user


async def get_current_host(current_user: User = Depends(get_current_user)) -> User:
    """
    Quiz-bank/game creation is host-only. Everyone self-registers as a
    plain player; an admin has to explicitly promote an account before it
    can do host things (see routes/admin.py). Admins can do host actions
    too — being an admin is a superset, not a separate lane.
    """
    if current_user.role not in (UserRole.HOST, UserRole.ADMIN):
        raise HTTPException(
            status.HTTP_403_FORBIDDEN, "Ask an admin to grant you host access first"
        )
    return current_user


async def get_current_admin(current_user: User = Depends(get_current_user)) -> User:
    if current_user.role != UserRole.ADMIN:
        raise HTTPException(status.HTTP_403_FORBIDDEN, "Admin access required")
    return current_user
