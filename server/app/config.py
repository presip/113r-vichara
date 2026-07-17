"""
Central app configuration, loaded from environment variables (see .env.example).
"""
from pydantic_settings import BaseSettings, SettingsConfigDict


class Settings(BaseSettings):
    model_config = SettingsConfigDict(env_file=".env", extra="ignore")

    # Postgres — points at whatever instance the host provides.
    database_url: str = "postgresql+asyncpg://vichara:changeme@localhost:5432/vichara"

    # Auth
    jwt_secret: str = "change-this-to-a-random-secret"
    jwt_algorithm: str = "HS256"
    access_token_expire_minutes: int = 60 * 24

    # Bootstrap admin: registration is open to everyone (default role =
    # player), so there's no in-app way to create the very first admin.
    # If set, the server creates this account (or promotes it if it
    # already exists as a regular user) to ADMIN on every startup.
    admin_username: str | None = None
    admin_email: str | None = None
    admin_password: str | None = None

    # Server
    host: str = "0.0.0.0"
    port: int = 8000

    # LAN discovery
    mdns_service_name: str = "vichara"
    mdns_enabled: bool = True


settings = Settings()
