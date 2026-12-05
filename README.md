# GlassRail

Explainable payment holds: screen cross-border payments on a graph, keep the path as proof, and show where the money is.

> **All data is synthetic. PayPal is sandbox only. No real money, people or watchlists.**

A screening and tracking layer for cross-border payments, built on one Relate graph. It decides
whether a payment looks risky, keeps the proof (a graph path), and shows where the payment is now.

## Use case

Sanctions screening on names alone causes two problems. A payer whose name looks like a watchlist
entry is frozen and sent to an analyst, even when the birth date, address and payment history all
differ (a false alarm). A payer with a clean name who owns a company sharing an address with a
sanctioned company passes, because name matching never looks at that link (a hidden risk).

GlassRail screens each payment by walking the graph up to three links from the payer, through
ownership, directorships, shared addresses, shared phones and past payments, to any sanctioned
entity. No path means AUTO-CLEAR. A path means HOLD FOR HUMAN REVIEW, with the path stored as proof
and explained in one sentence. A name match is only a candidate: it never counts as a link.

The same Payment node also carries its lineage: PayPal sandbox events, ISO 20022-style bank
messages and ledger entries. That answers "where is my money?" and flags stuck payments, missing
legs, duplicates and amount mismatches, each pointing at the records that prove it. Analysts review
held payments, and every release or reject goes to an audit trail.

The relationships that matter: who owns or directs which company, who shares an address or a phone,
who sent money to whom, and which records belong to which payment.

## How it uses Relate

- **Mode:** single file. `data/graph.rl`, opened with the `relate` Python library
  (`relate-db` on PyPI) inside the FastAPI backend.
- **Why this mode:** Relate runs in the backend's own process, so there is no database server to run
  or secure, and the graph survives restarts. Committing the one file lets judges open the exact
  graph we demo. Relate locks the file, so the API runs one worker and one thread owns the
  connection (see `docs/relate-notes.md`).
- **What the graph models:**
  - Screening: `Person` and `Company` (both also `Party`), `Address`, `Phone`, `BankAccount`,
    `SanctionedEntity`, `Decision`. Links: `OWNS`, `DIRECTOR_OF`, `REGISTERED_AT`, `SHARES_PHONE`,
    `SENT_FUNDS_TO` (rolled up from past payments).
  - Lineage: `Payment`, `PayPalEvent`, `BankMessage`, `LedgerEntry`, `Finding`, `AuditEvent`.
    Records link to their payment with `CORRELATES_WITH`, which stores how the match was made.
  - Decisions are hash-chained (`prevHash`), so editing a stored decision is detected.
- **The core query:** `graph/queries/three_hop_to_sanctioned.cypher`, one Cypher path query over
  five link types, `*1..3` hops, shortest first, row-capped. Every query in `graph/queries/` is
  a named file run with parameters only.

## Tech stack

| Part | Tool |
|---|---|
| Backend | FastAPI (Python 3.12), Pydantic |
| Graph | Relate by Neo4j |
| Frontend | React, Vite, TypeScript |
| Run | Docker Compose |
| Payments | PayPal sandbox only |

## Project structure

```
backend/        FastAPI app (app/api, ingest, screening, detect, decision, audit, graph) + tests
frontend/       React + Vite + TypeScript
graph/          Graph schema and named queries (graph/queries)
generator/      Synthetic data generator
data/           Relate store file and seed data
docs/           Notes, threat model, test report
tests/          End-to-end tests
.github/        CI, CodeQL, Dependabot
```

## Prerequisites

- Docker Desktop (running), for the one-command setup
- Python 3.12 and Node 20+, only if you run the parts without Docker

## 1. Setup (once)

```bash
cp .env.example .env
```

The values in `.env.example` are fake placeholders. Never commit your real `.env`.

## 2. Run everything with Docker (recommended)

Start Docker Desktop first and wait until it says "Engine running". Then:

```bash
docker compose up --build
```

- App: http://localhost:3000 (shows "Backend health: ok")
- Health check through the app: http://localhost:3000/api/health
- Only the frontend port is published. The backend port stays inside Docker.

Stop it:

```bash
docker compose down
```

Run in the background and read logs:

```bash
docker compose up --build -d
docker compose logs -f backend
```

Rebuild one service after a code change:

```bash
docker compose up --build backend
```

Optional graph service (placeholder until Task 2 decides embedded or server mode):

```bash
docker compose --profile server up --build
```

## 3. Run without Docker (for development)

### Backend

```bash
cd backend
python3 -m venv .venv
source .venv/bin/activate
pip install -e ".[dev]"
uvicorn app.main:app --reload
```

- Health: http://localhost:8000/health
- API docs: http://localhost:8000/docs

### Frontend (second terminal)

```bash
cd frontend
npm run lint
npm test
npm run build
```

Open http://localhost:5173. Requests to `/api` are proxied to the backend on port 8000.

No backend? Run the UI on built-in synthetic data: `npm run dev:mock` (log in as `analyst` /
`analyst-demo`, then search `hidden` or `clear`). `VITE_GRAPH_VIEW=list` shows the evidence path
as a list only.

## 4. Tests and checks

Backend tests:

```bash
cd backend
source .venv/bin/activate
pytest
```

Lint and security scans:

```bash
cd backend
ruff check .
bandit -r app
pip-audit
```

Frontend:

```bash
cd frontend
npm run lint
npm run build
```

Shortcuts from the repo root (need `make`):

| Command | What it does |
|---|---|
| `make up` | `docker compose up --build` |
| `make down` | `docker compose down` |
| `make test` | backend tests |
| `make lint` | ruff and frontend lint |

## API and login

Interactive docs are served at `/docs` (OpenAPI, built from the Pydantic models). Log in with
`POST /auth/login`. In `DEMO_MODE=local` the demo users are `analyst` / `analyst-demo` and
`admin` / `admin-demo`; otherwise set `ANALYST_PASSWORD` and `ADMIN_PASSWORD`. Tokens are short
lived and carry the role. Every route needs a token. Only the `analyst` role can release or
reject a held payment, and each review is written to the audit trail.

| Route | Purpose |
|---|---|
| `GET /payments/lookup?q=` | Find a payment by UETR, end-to-end id or a PayPal, bank or ledger id |
| `POST /payments/{uetr}/screen` | Screen once (a repeat returns the first decision) and run the detectors |
| `GET /payments/{uetr}/lineage` | Payment, timeline, findings and decision with its plain-English reason |
| `GET /payments/{uetr}/decision` | The decision and its masked evidence path |
| `GET /review/queue` | Held payments |
| `POST /payments/{uetr}/review` | `{"action": "release" \| "reject"}` (analyst only) |
| `GET /decisions/verify` | Check the decision hash chain |

The read-only MCP server for agents is not documented here yet. Its exact command has not been
verified against the installed Relate version.
## Environment variables

Defined in `.env.example`. Names only here, values live in `.env`.

| Variable | Meaning |
|---|---|
| `JWT_SECRET`, `JWT_TTL_MINUTES` | Login token secret and lifetime |
| `RELATE_MODE`, `RELATE_PATH`, `RELATE_URL` | How the backend reaches Relate (embedded or server) |
| `PAYPAL_BASE_URL`, `PAYPAL_CLIENT_ID`, `PAYPAL_CLIENT_SECRET`, `PAYPAL_WEBHOOK_ID` | PayPal sandbox only |
| `DEMO_MODE` | `local` for development |
| `RISK_THRESHOLD`, `MULE_MIN_SENDERS`, `MULE_WINDOW_HOURS` | Screening settings (starting values, tuned later) |

## CI

On every push GitHub Actions runs ruff, pytest, Bandit, pip-audit, the frontend lint and build,
gitleaks and CodeQL. Dependabot opens weekly update pull requests.

## Troubleshooting

| Problem | Fix |
|---|---|
| `failed to connect to the docker API ... docker.sock` | Docker Desktop is not running. Open it, wait for "Engine running", try again. |
| `no such service: #` | You pasted a line with a `# comment` into zsh. Run the command without the comment. |
| Backend exits with `OperationalError: io error: Permission denied` (Linux) | The backend runs as uid 10001 and must write `data/graph.rl`. Run `chmod -R a+rwX data` once. |
| Port 3000 is already in use | Change `"3000:8080"` in `docker-compose.yml`, or stop the other app. |
| `python3.12: command not found` | Use `python3` if it is 3.12 or newer, or `brew install python@3.12`. |
| Frontend shows "backend not reachable" | Backend is not running. Start Docker, or run uvicorn as in section 3. |
| `ModuleNotFoundError: app` when running pytest | Run it from the `backend` folder. |

## Where the data lives

- **Relate store:** `data/graph.rl` (single file, committed). It holds the seeded synthetic graph.
- **Seed files:** `data/seed/*.json`, made by `generator/generate.py` with a fixed seed (42), so
  `make seed` rebuilds the same graph every time.
- **Planted cases and expected results:** `docs/planted-cases.md`.
- **Schema and queries:** `graph/schema.cypher` and `graph/queries/*.cypher`.

To look inside the store without the app (stop the backend first, Relate locks the file):

```python
import relate
conn = relate.connect("data/graph.rl")
print(conn.execute("MATCH (p:Party {id: $id})-[r*1..3]-(s:SanctionedEntity) RETURN s.name LIMIT 1",
                   {"id": "P-HA-001"}).data())
```

## Synthetic data and sandbox notice

All people, companies, addresses, phones and trust scores are fake. The bank and ledger sides are
simulated in ISO 20022 style. Only the PayPal side is real, and only in the sandbox.

## License

Apache-2.0. See `LICENSE`.