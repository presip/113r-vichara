"""
One-time-per-startup admin bootstrap. Registration is open to anyone
(POST /api/auth/register always creates a PLAYER) — there's no in-app path
to the very first ADMIN account, so if ADMIN_USERNAME/ADMIN_PASSWORD are
set in the environment, make sure that account exists and is an admin
every time the server starts. Safe to run repeatedly: creates the account
once, then just promotes it if someone (or a fresh `create_all`) left it
as a lower role.
"""
from sqlmodel import select

from app.auth.security import hash_password
from app.config import settings
from app.database import async_session_factory
from app.models.user import User, UserRole


async def ensure_admin_account() -> None:
    if not settings.admin_username or not settings.admin_password:
        return  # bootstrap not configured — fall back to manual DB promotion

    async with async_session_factory() as session:
        result = await session.exec(
            select(User).where(User.username == settings.admin_username)
        )
        user = result.first()

        if user is None:
            user = User(
                username=settings.admin_username,
                email=settings.admin_email,
                hashed_password=hash_password(settings.admin_password),
                role=UserRole.ADMIN,
            )
            session.add(user)
            await session.commit()
            return

        if user.role != UserRole.ADMIN:
            user.role = UserRole.ADMIN
            session.add(user)
            await session.commit()
