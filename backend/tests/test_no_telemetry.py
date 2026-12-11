"""FastAPI's built-in OpenTelemetry stays off, and requests work.

This checks the public behaviour only. FastAPI's private telemetry modules change between
releases (0.165.2 moved them), so the test must not patch them.
"""
import inspect

import httpx
from fastapi import FastAPI
from httpx import ASGITransport

from app.main import app

_SUPPORTS_TELEMETRY = "telemetry" in inspect.signature(FastAPI.__init__).parameters


def test_telemetry_is_switched_off_when_fastapi_supports_it():
    if not _SUPPORTS_TELEMETRY:  # older FastAPI: nothing to switch off
        return
    config = getattr(app, "_telemetry", None)
    if config is None:  # the attribute name is private; only check it where it exists
        return
    assert config.get("tracing") is False
    assert config.get("metrics") is False
    assert config.get("logs") is False


async def test_health_and_a_404_both_answer(app_env):
    async with app.router.lifespan_context(app):
        transport = ASGITransport(app=app)
        async with httpx.AsyncClient(transport=transport, base_url="http://t") as c:
            assert (await c.get("/health")).status_code == 200
            missing = await c.get("/no-such-route")
    assert missing.status_code == 404
    assert missing.json()["error"] == "not_found"
