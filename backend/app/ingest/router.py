import json
import logging
import os
import re
from datetime import UTC, datetime
from typing import Annotated

from fastapi import APIRouter, Depends, Header, Request, Security

from app.deps import authenticate, get_graph
from app.errors import ApiError
from app.graph.client import GraphClient
from app.ingest import service
from app.ingest.iso20022 import MAX_XML_BYTES, parse_json_message, parse_message
from app.ingest.limits import read_limited
from app.ingest.models import (
    BankMessageIn,
    IngestResult,
    LedgerEntryIn,
    PaymentIn,
    PayPalEventIn,
)

logger = logging.getLogger("app.ingest.review")

router = APIRouter(
    prefix="/ingest", tags=["ingest"], dependencies=[Security(authenticate)]
)

_KEY = re.compile(r"^[A-Za-z0-9._:-]{1,128}$")


def idempotency_key(
    idempotency_key: Annotated[str | None, Header(alias="Idempotency-Key")] = None,
) -> str:
    if not idempotency_key:
        raise ApiError(400, "idempotency_key_required", "Header Idempotency-Key is required.")
    if not _KEY.fullmatch(idempotency_key):
        raise ApiError(
            400, "idempotency_key_invalid", "Idempotency-Key must be 1-128 letters, digits . _ : -"
        )
    return idempotency_key


Key = Annotated[str, Depends(idempotency_key)]
Graph = Annotated[GraphClient, Depends(get_graph)]


@router.post("/payment", response_model=IngestResult)
async def post_payment(body: PaymentIn, key: Key, graph: Graph) -> IngestResult:
    return await service.ingest_payment(graph, key, body)


@router.post("/ledger-entry", response_model=IngestResult)
async def post_ledger_entry(body: LedgerEntryIn, key: Key, graph: Graph) -> IngestResult:
    return await service.ingest_ledger_entry(graph, key, body)


@router.post("/paypal-event", response_model=IngestResult)
async def post_paypal_event(body: PayPalEventIn, key: Key, graph: Graph) -> IngestResult:
    return await service.ingest_paypal_event(graph, key, body)


@router.post("/bank-message", response_model=IngestResult)
async def post_bank_message(body: BankMessageIn, key: Key, graph: Graph) -> IngestResult:
    return await service.ingest_bank_message(graph, key, body)


@router.post("/bank-message-xml", response_model=IngestResult)
async def post_bank_message_xml(request: Request, key: Key, graph: Graph) -> IngestResult:
    """Read a raw ISO 20022 message (pacs.008, pacs.002 or camt.053).

    The body is XML, not JSON. It is capped, parsed with defusedxml and read by
    `parse_message`; then the Task 6 ingest service stores it. With XML_MODE=json the body
    is the same message as JSON (pacs.008, pacs.002 or camt.053 fields).
    """
    raw = await read_limited(request, MAX_XML_BYTES)
    if (os.getenv("XML_MODE") or "xml").strip().lower() == "json":
        # Fallback for a demo without raw XML: the same fields as JSON (generator format).
        try:
            data = json.loads(raw)
        except ValueError:
            raise ApiError(400, "invalid_message", "The body is not JSON.") from None
        return await service.ingest_bank_message(graph, key, parse_json_message(data))
    message = parse_message(raw)
    return await service.ingest_bank_message(graph, key, message)


@router.post("/payment/{uetr}/review", response_model=IngestResult)
async def post_payment_review(
    uetr: str,
    new_status: str,
    graph: Graph,
    subject: Annotated[str | None, Depends(authenticate)],
) -> IngestResult:
    """Release or reject a HELD payment (RELEASED or REJECTED) and write an audit event.

    The Decision is not rewritten: it stays as the tamper-evident record of the screening.
    """
    if new_status not in ("RELEASED", "REJECTED"):
        raise ApiError(400, "invalid_status", "Status must be one of: RELEASED, REJECTED")
    payment = await graph.run_named("get_payment", {"uetr": uetr})
    if not payment:
        raise ApiError(404, "payment_not_found", "No such payment.")
    if payment[0]["status"] != "HELD":
        raise ApiError(400, "not_held", "Payment is not HELD; no review needed.")
    now = datetime.now(UTC).strftime("%Y-%m-%dT%H:%M:%SZ")
    await graph.run_write(
        "update_payment_status",
        {
            "uetr": uetr,
            "status": new_status,
            "auditId": f"AUD-{uetr}-{new_status}",
            "actor": subject or "local",
            "now": now,
        },
    )
    logger.info("payment_reviewed uetr=%s old_status=HELD new_status=%s", uetr, new_status)
    return IngestResult(id=uetr, created=True, duplicate=False)