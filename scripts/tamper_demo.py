from __future__ import annotations

import asyncio
import json
import os
import sys
import tempfile
from pathlib import Path

ROOT = Path(__file__).resolve().parents[1]
sys.path.insert(0, str(ROOT / "backend"))
sys.path.insert(0, str(ROOT / "generator"))

EXPECTED = json.loads((ROOT / "data" / "seed" / "expected.json").read_text("utf-8"))
HIDDEN = next(c for c in EXPECTED["cases"] if c["caseId"] == "HIDDEN_ADDRESS")["paymentUetr"]


def build_store(path: Path) -> None:
    import loader
    import relate

    conn = relate.connect(str(path))
    try:
        loader.load_seed(conn)
    finally:
        conn.close()
    loader.post_load(path)


async def session(work):
    import httpx
    from app.main import app
    from httpx import ASGITransport

    async with app.router.lifespan_context(app):
        transport = ASGITransport(app=app)
        async with httpx.AsyncClient(transport=transport, base_url="http://t") as c:
            login = {"username": "analyst", "password": "analyst-demo"}
            token = (await c.post("/auth/login", json=login)).json()["token"]
            return await work(c, {"Authorization": f"Bearer {token}"})


async def screen_and_verify(c, h):
    d = (await c.post(f"/payments/{HIDDEN}/screen", headers=h)).json()
    print(f"  screened {HIDDEN}: {d['outcome']}, score {d['score']}")
    return (await c.get("/decisions/verify", headers=h)).json()


async def verify(c, h):
    return (await c.get("/decisions/verify", headers=h)).json()


def main() -> int:
    import logging

    import relate

    logging.disable(logging.CRITICAL)  # keep the output short for the video
    from app.config import get_settings

    with tempfile.TemporaryDirectory() as tmp:
        store = Path(tmp) / "tamper.rl"
        os.environ.update(RELATE_PATH=str(store), DEMO_MODE="local")
        get_settings.cache_clear()
        print("All data is synthetic. This runs on a temporary copy, not on the demo store.")
        print("1. Seed a fresh store and screen the HIDDEN_ADDRESS payment")
        build_store(store)
        before = asyncio.run(session(screen_and_verify))
        print(f"2. Chain check before the edit: {before}")
        print("3. Someone edits the stored decision directly in the file (HOLD becomes AUTO_CLEAR)")
        conn = relate.connect(str(store))
        try:
            conn.execute(
                f"MATCH (d:Decision {{id: 'DEC-{HIDDEN}'}}) SET d.outcome = 'AUTO_CLEAR', d.score = 0"
            )
        finally:
            conn.close()
        get_settings.cache_clear()
        after = asyncio.run(session(verify))
        print(f"4. Chain check after the edit:  {after}")
    detected = after["ok"] is False and after["brokenAtId"] == f"DEC-{HIDDEN}"
    print("RESULT: the edit was detected." if detected else "RESULT: the edit was NOT detected.")
    return 0 if before["ok"] and detected else 1


if __name__ == "__main__":
    raise SystemExit(main())