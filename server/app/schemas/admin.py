from pydantic import BaseModel

from app.models.user import UserRole


class SetRoleRequest(BaseModel):
    role: UserRole


class AdminUserOut(BaseModel):
    id: int
    username: str
    email: str | None
    role: UserRole
    is_active: bool
