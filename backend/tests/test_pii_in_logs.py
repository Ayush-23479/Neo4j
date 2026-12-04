import logging

import httpx
from httpx import ASGITransport

from app.main import app
from app.security import limiter

SYNTHETIC_EMAIL = "pat.synthetic@example.com"
SYNTHETIC_PHONE = "+99 1234567890"
SYNTHETIC_CARD = "4111 1111 1111 1111"


async def test_personal_data_in_a_request_never_reaches_the_logs(app_env, caplog):
    limiter.reset()
    caplog.set_level(logging.DEBUG)
    async with app.router.lifespan_context(app):
        transport = ASGITransport(app=app)
        async with httpx.AsyncClient(transport=transport, base_url="http://t") as c:
            # bad logins that carry personal data in the fields
            body = {"username": SYNTHETIC_EMAIL, "password": f"{SYNTHETIC_PHONE} {SYNTHETIC_CARD}"}
            r = await c.post("/auth/login", json=body)
            assert r.status_code == 401
            # a malformed ingest body, an error path that must not echo the body
            bad = {"note": SYNTHETIC_EMAIL, "phone": SYNTHETIC_PHONE, "card": SYNTHETIC_CARD}
            r2 = await c.post("/ingest/payment", json=bad, headers={"Idempotency-Key": "pii-1"})
            assert r2.status_code in (400, 401, 403, 422)
            for text in (r.text, r2.text):
                for secret in (SYNTHETIC_EMAIL, "1234567890", "4111"):
                    assert secret not in text
    for secret in (SYNTHETIC_EMAIL, "1234567890", "4111 1111", "4111111111"):
        assert secret not in caplog.text