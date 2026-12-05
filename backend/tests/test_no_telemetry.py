
import httpx
import pytest
from httpx import ASGITransport

from app.main import app


async def test_health_works_even_if_the_telemetry_bridge_would_crash(app_env, monkeypatch):
    # Older FastAPI has no built-in telemetry, so then there is nothing to guard.
    asgi = pytest.importorskip("fastapi.telemetry._asgi")

    class _Boom:
        @staticmethod
        def get_logger(*_a, **_k):
            raise TypeError("get_logger() takes 1 positional argument but 3 were given")

        @staticmethod
        def get_logger_provider():
            return object()

    # Pretend the installed opentelemetry-api looks "configured" and has a changed get_logger.
    monkeypatch.setattr(asgi, "_logs", _Boom)
    monkeypatch.setattr(asgi, "_unconfigured", lambda _provider: False)
    async with app.router.lifespan_context(app):
        transport = ASGITransport(app=app)
        async with httpx.AsyncClient(transport=transport, base_url="http://t") as c:
            r = await c.get("/health")
    assert r.status_code == 200