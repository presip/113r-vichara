from pydantic import BaseModel, EmailStr


class RegisterRequest(BaseModel):
    username: str
    email: EmailStr | None = None
    password: str
    # Both optional — defaults live on the User model itself so a bare
    # {username, password} registration (e.g. via /docs) still works.
    color: str | None = None
    avatar_seed: str | None = None


class LoginRequest(BaseModel):
    username: str
    password: str


class TokenResponse(BaseModel):
    access_token: str
    token_type: str = "bearer"


class UserOut(BaseModel):
    id: int
    username: str
    email: EmailStr | None
    role: str
    color: str
    avatar_seed: str
