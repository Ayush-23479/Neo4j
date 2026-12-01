import os
from functools import lru_cache

from pydantic import BaseModel, Field


class Settings(BaseModel):
    relate_path: str = "./data/graph.rl"
    graph_query_dir: str | None = None
    graph_row_limit: int = Field(default=100, ge=1, le=10_000)
    graph_timeout_s: float = Field(default=5.0, gt=0, le=120)
    risk_threshold: int = 50
    mule_min_senders: int = 5
    mule_window_hours: int = 24
    demo_mode: str = "local"
    jwt_secret: str | None = None
    jwt_ttl_minutes: int = Field(default=15, ge=1, le=60)  # short-lived tokens
    login_rate: str = "5/minute"
    screen_rate: str = "30/minute"
    cors_origins: list[str] = Field(default_factory=list)  # empty: same-origin only
    max_body_bytes: int = Field(default=1_048_576, ge=1024)


def _env(name: str, default: str | None = None) -> str | None:
    value = os.getenv(name)
    return value if value not in (None, "") else default


def load_settings() -> Settings:
    """Build Settings from the environment. Fails fast on an unsafe setup."""
    relate_path = _env("RELATE_PATH", "./data/graph.rl") or "./data/graph.rl"
    if not relate_path.endswith(".rl"):
        raise RuntimeError(
            f"RELATE_PATH must end with .rl (got {relate_path!r}). Fix it in .env, "
            "e.g. ./data/graph.rl"
        )
    settings = Settings(
        relate_path=relate_path,
        graph_query_dir=_env("GRAPH_QUERY_DIR"),
        graph_row_limit=int(_env("GRAPH_ROW_LIMIT", "100") or 100),
        graph_timeout_s=float(_env("GRAPH_TIMEOUT_S", "5") or 5),
        risk_threshold=int(_env("RISK_THRESHOLD", "50") or 50),
        mule_min_senders=int(_env("MULE_MIN_SENDERS", "5") or 5),
        mule_window_hours=int(_env("MULE_WINDOW_HOURS", "24") or 24),
        demo_mode=_env("DEMO_MODE", "local") or "local",
        jwt_secret=_env("JWT_SECRET"),
        jwt_ttl_minutes=int(_env("JWT_TTL_MINUTES", "15") or 15),
        login_rate=_env("LOGIN_RATE_LIMIT", "5/minute") or "5/minute",
        screen_rate=_env("SCREEN_RATE_LIMIT", "30/minute") or "30/minute",
        cors_origins=[o.strip() for o in (_env("CORS_ORIGINS", "") or "").split(",") if o.strip()],
        max_body_bytes=int(_env("MAX_BODY_BYTES", "1048576") or 1048576),
    )
    if settings.demo_mode != "local" and not settings.jwt_secret:
        raise RuntimeError("JWT_SECRET is required when DEMO_MODE is not 'local'.")
    if settings.jwt_secret and len(settings.jwt_secret) < 32:
        raise RuntimeError("JWT_SECRET must be at least 32 characters.")
    if "*" in settings.cors_origins:
        raise RuntimeError("CORS_ORIGINS must list exact origins, not *.")
    return settings


@lru_cache
def get_settings() -> Settings:
    return load_settings()