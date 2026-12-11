import re

import httpx
from httpx import ASGITransport

from app.config import get_settings
from app.main import app

# Public on purpose: health check, login, register, and the PayPal webhook
# (the webhook is checked by its signature).
PUBLIC = {"/health", "/auth/login", "/auth/register", "/ingest/paypal/webhook"}
DUMMY = {
    "uetr": "11111111-2222-4333-8444-5555555555aa",
    "party_id": "P-1",
}


def _url(path: str) -> str:
    return re.sub(r"\{(\w+)\}", lambda m: DUMMY.get(m.group(1), "x"), path)


async def test_every_route_denies_a_caller_without_a_token(app_env, monkeypatch):
    monkeypatch.setenv("DEMO_MODE", "sandbox")  # outside local mode, ingest needs a token too
    monkeypatch.setenv("JWT_SECRET", "s" * 32)
    get_settings.cache_clear()
    # OpenAPI lists every route, also those added with include_router.
    paths = app.openapi()["paths"]
    assert len(paths) >= 10  # guard: the walk must really see the routes
    async with app.router.lifespan_context(app):
        transport = ASGITransport(app=app)
        async with httpx.AsyncClient(transport=transport, base_url="http://t") as c:
            open_routes = []
            for path, methods in paths.items():
                if path in PUBLIC:
                    continue
                for method in sorted(methods):
                    r = await c.request(method.upper(), _url(path), json={})
                    if r.status_code not in (401, 403):
                        open_routes.append(f"{method.upper()} {path} -> {r.status_code}")
            assert open_routes == [], f"routes that answer without a token: {open_routes}"