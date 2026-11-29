"""Task 12: time the three-hop walk on the demo parties.

Run it yourself and quote your own numbers; these are the only speed numbers
the README may carry:

    python backend/app/screening/bench.py

It reads the store at RELATE_PATH (default ./data/graph.rl), so run
`make seed` first if the store is not there yet.
"""

from __future__ import annotations

import asyncio
import json
import statistics
import sys
import time
from pathlib import Path

BACKEND = Path(__file__).resolve().parents[2]
ROOT = Path(__file__).resolve().parents[3]
sys.path.insert(0, str(BACKEND))

from app.config import get_settings  # noqa: E402
from app.graph.client import GraphClient  # noqa: E402
from app.screening.walk import find_paths  # noqa: E402

EXPECTED_FILE = ROOT / "data" / "seed" / "expected.json"


def demo_parties() -> list[tuple[str, str]]:
    """(caseId, partyId) for every planted screening case in the seed."""
    expected = json.loads(EXPECTED_FILE.read_text(encoding="utf-8"))
    return [(case["caseId"], case["partyId"]) for case in expected["cases"] if case.get("partyId")]


async def run() -> int:
    settings = get_settings()
    graph = GraphClient(
        settings.relate_path,
        query_dir=settings.graph_query_dir,
        default_limit=settings.graph_row_limit,
        default_timeout_s=settings.graph_timeout_s,
    )
    timings: list[float] = []
    try:
        print(f"Store: {settings.relate_path}")
        parties = demo_parties()
        # One warm-up pass, so the numbers show the query and not the first
        # read of the store from disk.
        for _case_id, party_id in parties:
            await find_paths(graph, party_id)
        print(f"  {'case':<16} {'party':<10} {'time':>10}  result")
        for case_id, party_id in parties:
            start = time.perf_counter()
            paths = await find_paths(graph, party_id)
            elapsed_ms = (time.perf_counter() - start) * 1000
            timings.append(elapsed_ms)
            hops = paths[0].hops if paths else 0
            print(f"  {case_id:<16} {party_id:<10} {elapsed_ms:8.1f} ms  "
                  f"{len(paths)} path(s), {hops} hops")
    finally:
        await graph.close()
    if not timings:
        print("No demo parties found in data/seed/expected.json")
        return 1
    print(
        f"  min {min(timings):.1f} ms | median {statistics.median(timings):.1f} ms "
        f"| max {max(timings):.1f} ms  (after one warm-up pass)"
    )
    return 0


if __name__ == "__main__":
    raise SystemExit(asyncio.run(run()))
