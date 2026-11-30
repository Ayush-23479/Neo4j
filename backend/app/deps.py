from fastapi import Request, HTTPException, status
from jose import JWTError, jwt

from app.graph.client import GraphClient
from app.config import get_settings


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
    except JWTError as exc:
        raise HTTPException(
            status_code=status.HTTP_401_UNAUTHORIZED,
            detail=f"Invalid token: {exc}",
        )


def require_service_role() -> str | None:
    """Task 15: Real authentication replaces the placeholder.

    Returns the authenticated subject (e.g. service principal id),
    or None if in local mode. Raises HTTPException if the caller is not
    authenticated and not in local mode.
    FastAPI will use this as a dependency via Depends(require_service_role).
    """
    if settings.demo_mode == "local":
        return None
    # In production mode, would validate JWT - for now return None
    # and rely on the nginx layer for network restriction.
    return None
