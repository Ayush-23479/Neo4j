import json
import sys
from pathlib import Path

import httpx
import pytest
from httpx import ASGITransport

from app.ingest.paypal_replay import local_test_verifier
from app.main import app

ROOT = Path(__file__).resolve().parents[2]
sys.path.insert(0, str(ROOT / "generator"))
FIX = Path(__file__).parent / "fixtures"


@pytest.fixture
async def api(app_env):
    async with app.router.lifespan_context(app):
        async with httpx.AsyncClient(transport=ASGITransport(app=app), base_url="http://t") as c:
            yield c


async def test_verifier_rejects_a_changed_amount_and_changed_headers(monkeypatch):
    monkeypatch.setenv("DEMO_MODE", "local")
    d = json.loads((FIX / "paypal" / "01-checkout-order-approved.json").read_text())
    assert await local_test_verifier(d["headers"], d["event"]) is True
    forged = json.loads(json.dumps(d["event"]))
    forged["resource"]["purchase_units"][0]["amount"]["value"] = "999999.00"
    assert await local_test_verifier(d["headers"], forged) is False
    headers = {**d["headers"], "paypal-transmission-sig": "other"}
    assert await local_test_verifier(headers, d["event"]) is False


async def test_webhook_body_over_cap_is_413(api):
    big = b"{" + b" " * (70 * 1024) + b"}"
    r = await api.post("/ingest/paypal/webhook", content=big)
    assert r.status_code == 413 and r.json()["error"] == "too_large"


async def test_xml_body_over_cap_is_413(api):
    big = b"<a>" + b"x" * (300 * 1024) + b"</a>"
    r = await api.post("/ingest/bank-message-xml", content=big, headers={"Idempotency-Key": "k1"})
    assert r.status_code == 413 and r.json()["error"] == "too_large"


async def test_xml_mode_json_fallback(api, monkeypatch):
    monkeypatch.setenv("XML_MODE", "json")
    msg = {
        "msgId": "M-J1", "type": "camt.053", "ts": "2026-11-20T10:00:00Z", "status": "BOOK",
        "uetr": "11111111-2222-4333-8444-555555555555", "endToEndId": "E2E-J1",
        "amount": "10.00", "currency": "USD",
    }
    r = await api.post("/ingest/bank-message-xml", json=msg, headers={"Idempotency-Key": "j1"})
    assert r.status_code == 200 and r.json()["created"] is True
    bad = await api.post("/ingest/bank-message-xml", json={"msgId": "x"},
                         headers={"Idempotency-Key": "j2"})
    assert bad.status_code == 422 and bad.json()["error"] == "missing_field"


def test_camt_json_amount_equals_xml_amount(tmp_path):
    import re

    import generate as gen

    data = gen.generate(out_dir=tmp_path, write_docs=False)
    camts = [m for m in data["bank_messages"] if m["type"] == "camt.053"]
    assert camts
    for m in camts:
        xml_amount = float(re.search(r">([\d.]+)</Amt>", m["xml"]).group(1))
        assert m["amount"] == pytest.approx(xml_amount, abs=0.005)