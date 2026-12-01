from fastapi import Request

from app.auth import current_user
from app.config import get_settings
from app.errors import ApiError
from app.graph.client import GraphClient


def get_graph(request: Request) -> GraphClient:
    """The one shared GraphClient, created at startup (see main.py lifespan)."""
    return request.app.state.graph


async def authenticate(request: Request) -> str | None:
    """Guard for the ingest API.

    DEMO_MODE=local skips the check so the generator and tests can load data; nginx blocks
    /api/ingest from outside either way. In every other mode the caller needs a valid token
    with the admin role. Returns the subject, or None in local mode.
    """
    if get_settings().demo_mode == "local":
        return None
    user = current_user(request)
    if user.role != "admin":
        raise ApiError(403, "forbidden", "Only the admin role may ingest records.")
    return user.username
