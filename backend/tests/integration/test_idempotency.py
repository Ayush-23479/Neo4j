import httpx
import relate
from httpx import ASGITransport

from app.config import get_settings
from app.main import app

PAYMENT = {
    "uetr": "99999999-2222-4333-8444-5555555555aa",
    "endToEndId": "E2E-IDEM-1",
    "amount": "42.00",
    "currency": "EUR",
    "payerId": "P-1",
    "payeeId": "P-2",
    "createdAt": "2026-11-20T10:00:00Z",
}


def read_payments() -> list[dict]:
    conn = relate.connect(get_settings().relate_path)
    try:
        cursor = conn.execute(
            "MATCH (p:Payment) RETURN p.uetr AS uetr, p.ingestCount AS ingestCount"
        )
        return [row.data() for row in cursor.fetchmany(100)]
    finally:
        conn.close()


async def test_the_same_payment_five_times_gives_one_node(app_env):
    async with app.router.lifespan_context(app):
        transport = ASGITransport(app=app)
        async with httpx.AsyncClient(transport=transport, base_url="http://t") as c:
            key = {"Idempotency-Key": "idem-1"}
            results = [await c.post("/ingest/payment", json=PAYMENT, headers=key) for _ in range(5)]
    assert [r.status_code for r in results] == [200] * 5
    assert [r.json()["created"] for r in results] == [True, False, False, False, False]
    assert [r.json()["duplicate"] for r in results] == [False, True, True, True, True]
    payments = read_payments()
    assert [p["uetr"] for p in payments] == [PAYMENT["uetr"]]


async def test_five_parallel_sends_still_give_one_node(app_env):
    import asyncio

    async with app.router.lifespan_context(app):
        transport = ASGITransport(app=app)
        async with httpx.AsyncClient(transport=transport, base_url="http://t") as c:
            results = await asyncio.gather(
                *[
                    c.post("/ingest/payment", json=PAYMENT, headers={"Idempotency-Key": "idem-2"})
                    for _ in range(5)
                ]
            )
    assert all(r.status_code == 200 for r in results)
    assert sum(1 for r in results if r.json()["created"]) == 1
    assert len(read_payments()) == 1