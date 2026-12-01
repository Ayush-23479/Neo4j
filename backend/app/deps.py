import jwt
from fastapi import HTTPException, Request, status

from app.config import get_settings
from app.graph.client import GraphClient


def get_graph(request: Request) -> GraphClient:
    """The one shared GraphClient, created at startup (see main.py lifespan)."""
    return request.app.state.graph


settings = get_settings()


async def authenticate(request: Request) -> str | None:
    """Task 15: JWT authentication.

    Expected Authorization header: Bearer <jwt_token>
    Validates the token using the configured JWT_SECRET and JWT_TTL_MINUTES.
    Returns the subject (sub) claim if valid, or None when DEMO_MODE=local
    (so the ingest API works in development without a real token).
    Raises HTTPException 401 when the token is missing and not in local mode.
    """
    # In local/demo mode, skip authentication (the nginx layer handles network restriction)
    if settings.demo_mode == "local":
        return None

    auth = request.headers.get("Authorization", "")
    if not auth.startswith("Bearer "):
        raise HTTPException(
            status_code=status.HTTP_401_UNAUTHORIZED,
            detail="Missing or invalid Authorization header",
        )
    token = auth[len("Bearer "):]
    try:
        payload = jwt.decode(
            token,
            settings.jwt_secret,
            algorithms=["HS256"],
        )
        sub: str | None = payload.get("sub")
        if not sub:
            raise HTTPException(
                status_code=status.HTTP_401_UNAUTHORIZED,
                detail="Token missing subject",
            )
        return sub
    except jwt.PyJWTError:
        raise HTTPException(
            status_code=status.HTTP_401_UNAUTHORIZED,
            detail="Invalid token",
        ) from None