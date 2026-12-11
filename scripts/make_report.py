from __future__ import annotations

import asyncio
import json
import os
import platform
import statistics
import sys
import tempfile
import time
from collections import defaultdict
from datetime import UTC, datetime
from pathlib import Path

ROOT = Path(__file__).resolve().parents[1]
BACKEND = ROOT / "backend"
sys.path.insert(0, str(BACKEND))
sys.path.insert(0, str(ROOT / "generator"))

REPORT = ROOT / "docs" / "test-report.md"
EXPECTED = json.loads((ROOT / "data" / "seed" / "expected.json").read_text("utf-8"))
OUTCOME_FOR = {"AUTO_CLEARED": "AUTO_CLEAR", "HELD": "HOLD"}


class Collector:
    """A pytest plugin that remembers every result and its label."""

    def __init__(self) -> None:
        self.labels: dict[str, str] = {}
        self.results: dict[str, tuple[str, float]] = {}

    def pytest_collection_modifyitems(self, items) -> None:
        for item in items:
            sandbox = item.get_closest_marker("sandbox") is not None
            self.labels[item.nodeid] = "PayPal sandbox" if sandbox else "simulated"

    def pytest_runtest_logreport(self, report) -> None:
        if report.when == "call" or (report.when == "setup" and report.outcome != "passed"):
            self.results[report.nodeid] = (report.outcome, report.duration)


def run_tests() -> Collector:
    import pytest

    collector = Collector()
    os.chdir(BACKEND)
    code = pytest.main(["-q", "-p", "no:cacheprovider", "tests"], plugins=[collector])
    print(f"pytest exit code: {code}")
    return collector


def category(nodeid: str) -> str:
    parts = nodeid.split("/")
    return parts[1] if len(parts) > 2 else "unit and API"


def build_store(path: Path) -> float:
    """Seed a fresh store the way `make seed` does. Returns the measured seconds."""
    import loader
    import relate

    start = time.perf_counter()
    conn = relate.connect(str(path))
    try:
        loader.load_seed(conn)
    finally:
        conn.close()
    loader.post_load(path)  # starts its own event loop, so call this outside one
    return time.perf_counter() - start


async def planted_cases(store: Path) -> list[dict]:
    """Screen every planted case through the real API on the given fresh store."""
    import httpx
    from app.config import get_settings
    from httpx import ASGITransport

    os.environ.update(RELATE_PATH=str(store), DEMO_MODE="local")
    get_settings.cache_clear()

    from app.main import app

    rows: list[dict] = []
    async with app.router.lifespan_context(app):
        transport = ASGITransport(app=app)
        async with httpx.AsyncClient(transport=transport, base_url="http://t") as c:
            login = {"username": "analyst", "password": "analyst-demo"}
            token = (await c.post("/auth/login", json=login)).json()["token"]
            h = {"Authorization": f"Bearer {token}"}
            for case in EXPECTED["cases"]:
                uetr = case["paymentUetr"]
                t0 = time.perf_counter()
                decision = (await c.post(f"/payments/{uetr}/screen", headers=h)).json()
                ms = (time.perf_counter() - t0) * 1000
                lineage = (await c.get(f"/payments/{uetr}/lineage", headers=h)).json()
                findings = sorted(f["kind"] for f in lineage["findings"])
                ok = (
                    lineage["payment"]["status"] == case["expectedOutcome"]
                    and decision["outcome"] == OUTCOME_FOR[case["expectedOutcome"]]
                    and findings == sorted(case.get("expectedFindings", []))
                    and (decision["hopsToSanctioned"] or 0) == case.get("expectedHops", 0)
                )
                if "expectedSignal" in case:
                    ok = ok and case["expectedSignal"] in decision["reasonCodes"]
                rows.append(
                    {
                        "case": case["caseId"],
                        "expected": case["expectedOutcome"],
                        "status": lineage["payment"]["status"],
                        "hops": decision["hopsToSanctioned"] or 0,
                        "reasons": ", ".join(decision["reasonCodes"]) or "-",
                        "findings": ", ".join(findings) or "-",
                        "ok": ok,
                        "ms": ms,
                    }
                )
    return rows


async def walk_times(store: Path) -> list[tuple[str, float]]:
    """Time the three-hop walk on every demo party (Task 12), after one warm-up pass."""
    from app.config import get_settings
    from app.graph.client import GraphClient
    from app.screening.walk import find_paths

    os.environ["RELATE_PATH"] = str(store)
    get_settings.cache_clear()
    settings = get_settings()
    graph = GraphClient(
        settings.relate_path,
        query_dir=settings.graph_query_dir,
        default_limit=settings.graph_row_limit,
        default_timeout_s=settings.graph_timeout_s,
    )
    out: list[tuple[str, float]] = []
    try:
        parties = [(c["caseId"], c["partyId"]) for c in EXPECTED["cases"] if c.get("partyId")]
        for _case, party in parties:
            await find_paths(graph, party)
        for case_id, party in parties:
            t0 = time.perf_counter()
            await find_paths(graph, party)
            out.append((case_id, (time.perf_counter() - t0) * 1000))
    finally:
        await graph.close()
    return out


def table(headers: list[str], rows: list[list[str]]) -> str:
    lines = ["| " + " | ".join(headers) + " |", "|" + "|".join("---" for _ in headers) + "|"]
    lines += ["| " + " | ".join(r) + " |" for r in rows]
    return "\n".join(lines)


def main() -> int:
    collector = run_tests() if "--no-tests" not in sys.argv else Collector()
    from app.config import get_settings

    with tempfile.TemporaryDirectory() as tmp:
        store = Path(tmp) / "report.rl"
        seed_seconds = build_store(store)
        cases = asyncio.run(planted_cases(store))
        get_settings.cache_clear()
        walks = asyncio.run(walk_times(store))

    by_cat: dict[str, dict[str, int]] = defaultdict(lambda: defaultdict(int))
    label_of: dict[str, set[str]] = defaultdict(set)
    for nodeid, (outcome, _d) in collector.results.items():
        cat = category(nodeid)
        by_cat[cat][outcome] += 1
        label_of[cat].add(collector.labels.get(nodeid, "simulated"))
    total = len(collector.results)
    passed = sum(1 for o, _ in collector.results.values() if o == "passed")
    failed = [n for n, (o, _) in collector.results.items() if o == "failed"]

    now = datetime.now(UTC).strftime("%Y-%m-%d %H:%M UTC")
    out = [
        "# Test report",
        "",
        "All data is synthetic. PayPal is sandbox only, and no automatic test calls it: PayPal is",
        "replaced by a mock or by recorded events, so every row below is **simulated** unless the",
        "label says **PayPal sandbox**.",
        "",
        (
            f"Generated by `make report` on {now}. Python {platform.python_version()}, "
            f"{platform.system()} {platform.machine()}. Numbers are from this run only."
        ),
        "",
        "## Test run",
        "",
        (
            f"{passed} of {total} tests passed"
            + (f"; failed: {', '.join(failed)}" if failed else ".")
            if total
            else "The test run was skipped (--no-tests). Run `make report` for the full report."
        ),
        "",
        table(
            ["Group", "Passed", "Failed", "Skipped", "Result source"],
            [
                [
                    cat,
                    str(v.get("passed", 0)),
                    str(v.get("failed", 0)),
                    str(v.get("skipped", 0)),
                    ", ".join(sorted(label_of[cat])),
                ]
                for cat, v in sorted(by_cat.items())
            ],
        ),
        "",
        "## Planted cases, through the real API",
        "",
        "Each row is one screening call on a fresh temporary Relate file built from the seed.",
        "",
        table(
            ["Case", "Expected", "Status", "Hops", "Reason codes", "Findings", "Result", "Source"],
            [
                [
                    r["case"], r["expected"], r["status"], str(r["hops"]), r["reasons"],
                    r["findings"], "pass" if r["ok"] else "FAIL", "simulated",
                ]
                for r in cases
            ],
        ),
        "",
        "## Measured times",
        "",
        f"Seed and load into a fresh store: {seed_seconds:.1f} s (includes matching and roll-ups).",
        "",
        "Screening call through the API (screen + detectors), first call per case:",
        "",
        table(["Case", "ms"], [[r["case"], f"{r['ms']:.1f}"] for r in cases]),
        "",
        "Three-hop walk on each demo party, after one warm-up pass (as in `bench.py`):",
        "",
        table(["Case", "ms"], [[c, f"{ms:.1f}"] for c, ms in walks]),
        "",
        (
            f"Walk: min {min(m for _, m in walks):.1f} ms, "
            f"median {statistics.median(m for _, m in walks):.1f} ms, "
            f"max {max(m for _, m in walks):.1f} ms."
        ),
        "",
        "These are single runs on one machine. Quote them with that sentence, or run `make report`",
        "again on your own machine.",
        "",
    ]
    REPORT.write_text("\n".join(out), encoding="utf-8")
    print(f"Wrote {REPORT}")
    all_ok = not failed and all(r["ok"] for r in cases)
    return 0 if all_ok else 1


if __name__ == "__main__":
    raise SystemExit(main())