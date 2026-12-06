import httpx
from httpx import ASGITransport

from app.main import app


async def test_a_blank_or_carriage_return_password_falls_back_to_the_demo_password(
    app_env, monkeypatch
):
    monkeypatch.setenv("ADMIN_PASSWORD", "\r")  # what a Windows-saved .env can leave behind
    monkeypatch.setenv("ANALYST_PASSWORD", "  ")
    async with app.router.lifespan_context(app):
        transport = ASGITransport(app=app)
        async with httpx.AsyncClient(transport=transport, base_url="http://t") as c:
            for user in ("admin", "analyst"):
                body = {"username": user, "password": f"{user}-demo"}
                assert (await c.post("/auth/login", json=body)).status_code == 200