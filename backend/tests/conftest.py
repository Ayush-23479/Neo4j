import asyncio
import sys
from pathlib import Path

import pytest
import relate

from app.config import get_settings
from app.graph.client import GraphClient

ROOT = Path(__file__).resolve().parents[2]
sys.path.insert(0, str(ROOT / "generator"))

import generate  # noqa: E402
import loader  # noqa: E402


@pytest.fixture
def app_env(tmp_path, monkeypatch):
    """Point the app at its own temporary graph file."""
    monkeypatch.setenv("RELATE_PATH", str(tmp_path / "app_test.rl"))
    monkeypatch.setenv("DEMO_MODE", "local")
    monkeypatch.setenv("LOGIN_RATE_LIMIT", "1000/minute")
    monkeypatch.setenv("SCREEN_RATE_LIMIT", "1000/minute")
    monkeypatch.delenv("GRAPH_QUERY_DIR", raising=False)
    get_settings.cache_clear()
    yield tmp_path
    get_settings.cache_clear()


@pytest.fixture(scope="session")
def seed_dir(tmp_path_factory):
    """The synthetic seed files, generated once for the whole test run."""
    out = tmp_path_factory.mktemp("seed")
    generate.generate(out_dir=out, write_docs=False)
    return out


@pytest.fixture(scope="module")
def seeded_graph(seed_dir, tmp_path_factory):
    """A fresh graph built from the synthetic seed, opened through GraphClient.

    One store per test module: Relate locks the file, so only one connection
    may hold it at a time.
    """
    old_seed_dir = loader.SEED_DIR
    loader.SEED_DIR = seed_dir
    store = tmp_path_factory.mktemp("graph") / "seeded.rl"
    conn = relate.connect(str(store))
    try:
        loader.load_seed(conn)
    finally:
        conn.close()
        loader.SEED_DIR = old_seed_dir
    client = GraphClient(str(store))
    yield client
    asyncio.run(client.close())


@pytest.fixture(scope="module")
def linked_graph(seeded_graph):
    """The seeded graph after Task 9 and 10: records linked to payments, roll-ups built."""
    from app.detect.matcher import relink_orphans
    from app.screening.profile import build_rollups

    async def prepare():
        await relink_orphans(seeded_graph)
        await build_rollups(seeded_graph)

    asyncio.run(prepare())
    return seeded_graph


@pytest.fixture
def seeded_store(app_env, seed_dir):
    """A fresh temporary store: synthetic seed, records matched to payments, roll-ups built.

    Same steps as `make seed`. Never touches the committed data/graph.rl.
    """
    store = app_env / "app_test.rl"
    old = loader.SEED_DIR
    loader.SEED_DIR = seed_dir
    conn = relate.connect(str(store))
    try:
        loader.load_seed(conn)
    finally:
        conn.close()
        loader.SEED_DIR = old
    loader.post_load(store)
    return store


@pytest.fixture
async def api_client(seeded_store):
    """The real app, started on the fresh store, with an HTTP client in front of it (Task 19)."""
    import httpx
    from httpx import ASGITransport

    from app.main import app

    async with app.router.lifespan_context(app):
        transport = ASGITransport(app=app)
        async with httpx.AsyncClient(transport=transport, base_url="http://t") as client:
            yield client