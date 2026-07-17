"""
Admin-only user management. Registration (POST /api/auth/register) always
creates a plain PLAYER — the only way to grant host (or admin) privileges
is through here, gated on get_current_admin.
"""
from fastapi import APIRouter, Depends, HTTPException, status
from sqlmodel import select
from sqlmodel.ext.asyncio.session import AsyncSession

from app.auth.deps import get_current_admin
from app.database import get_session
from app.models.user import User
from app.schemas.admin import AdminUserOut, SetRoleRequest

router = APIRouter(prefix="/api/admin", tags=["admin"])


@router.get("/users", response_model=list[AdminUserOut])
async def list_users(
    session: AsyncSession = Depends(get_session),
    _admin: User = Depends(get_current_admin),
):
    result = await session.exec(select(User).order_by(User.username))
    return [
        AdminUserOut(id=u.id, username=u.username, email=u.email, role=u.role, is_active=u.is_active)
        for u in result.all()
    ]


@router.post("/users/{user_id}/role", response_model=AdminUserOut)
async def set_user_role(
    user_id: int,
    payload: SetRoleRequest,
    session: AsyncSession = Depends(get_session),
    admin: User = Depends(get_current_admin),
):
    user = await session.get(User, user_id)
    if user is None:
        raise HTTPException(status.HTTP_404_NOT_FOUND, "User not found")
    if user.id == admin.id and payload.role != user.role:
        # Not a security rule, just a footgun guard: an admin locking
        # themselves out with no other admin account left would need
        # direct DB access (or the ADMIN_USERNAME bootstrap) to recover.
        raise HTTPException(status.HTTP_400_BAD_REQUEST, "Can't change your own role")

    user.role = payload.role
    session.add(user)
    await session.commit()
    await session.refresh(user)
    return AdminUserOut(
        id=user.id, username=user.username, email=user.email, role=user.role, is_active=user.is_active
    )
