# GlassRail

Explainable payment holds: screen cross-border payments on a graph, keep the path as proof, and show where the money is.

# Explainable Payment Holds

> **All data is synthetic. PayPal is sandbox only. No real money, people or watchlists.**

Built for the Relate by Neo4j Hackathon.

A screening and tracking layer for cross-border payments, built on one Relate graph. It decides
whether a payment looks risky, keeps the proof (a graph path) and says why in plain English, and
shows where the payment is now.

## Use case

When a payment is held, a person has to know why. A bare "score 87" is not an answer. This project
holds a payment only when it can show the proof, and it shows that proof as a path in a graph.

Two checks run on every payment. The **name check** compares the payee with a synthetic watchlist
and says whether it is likely the same person, or a different person with a similar name (a false
alarm that is cleared). The **three-hop walk** follows ownership, director, address and phone links
from the payee for up to three hops to a sanctioned entity, so a clean name with a hidden link is
still held. The result is a score, a decision (AUTO-CLEAR or HOLD) and a sentence such as
"Held: Marta Voss is 3 hops from Orlin Freight Group: an ownership link with Northwind Trading
Ltd, a registered address, which is also the address of Orlin Freight Group." A hold is a
recommendation: an analyst releases or rejects it, and every review is written to a hash-chained
audit trail.

The second half is lineage, "where is my money?". PayPal sandbox events, simulated bank messages
(ISO 20022 style) and ledger entries are matched to one payment (by UETR first), put on one
timeline, and four detectors flag a payment that is stuck, has a missing leg, was delivered twice,
or whose amounts do not add up.

## Mode and how it uses Relate

- **Mode: embedded, single file.** Relate runs as a library inside the FastAPI process and stores
  everything in one file, `data/graph.rl` (`RELATE_MODE=embedded`, `RELATE_PATH`).
- **Why:** it was tested and works (see `docs/relate-notes.md`). It needs no second service, the
  whole demo is one Docker Compose, and the store file can be committed and opened again.
- **One process per file.** A second process on the same file fails with "storage locked", so the
  API runs with one worker, and one dedicated thread owns the connection (`GraphClient`).
- **What the graph models:** parties (people and companies), addresses, phones, bank accounts,
  sanctioned entities, payments, PayPal events, bank messages, ledger entries, decisions, findings
  and audit events. The full data dictionary is in [`graph/README.md`](graph/README.md).
- **What Relate does here:**
  - the three-hop walk is one query over mixed link types (`OWNS`, `DIRECTOR_OF`, `REGISTERED_AT`,
    `SHARES_PHONE`, `SENT_FUNDS_TO`) with a depth limit of 3;
  - every record is merged on a unique key, so the same payment sent five times is one node;
  - records that arrive out of order are linked to their payment afterwards (`CORRELATES_WITH`);
  - decisions and audit events are nodes in two hash chains, checked by the API.
- Every query is a named file in `graph/queries/` run with parameters only.

More: [`docs/architecture.md`](docs/architecture.md).

## Quick start

You need Docker Desktop (running), and Python 3 and `make` on the machine (the seed step runs
locally, once).

```bash
cp .env.example .env     # fake placeholders only; never commit a real .env
make demo
```

`make demo` creates the Python environment if needed, seeds the synthetic data into a fresh Relate
file, runs the three-hop benchmark, starts Docker Compose, waits for `/health`, and prints the
URLs, the demo logins and three demo payment ids. Then open http://localhost:3000.

Check that a fresh clone works, using only committed files:

```bash
bash scripts/fresh_clone_check.sh
```

## Planted cases and results

The seed (`python generator/generate.py`, seed 42) plants ten cases. This table is the result of
screening each one through the real API on a fresh temporary store (all results are simulated:
synthetic data, PayPal not called). `make report` rebuilds it, and `docs/test-report.md` holds the
measured times.

| Case | What is planted | Expected | Result |
|---|---|---|---|
| FALSE_ALARM | Common name matches a watchlist entry, but birth year, country, address and history differ | AUTO_CLEARED, 0 hops | AUTO_CLEARED, 0 hops |
| HIDDEN_ADDRESS | Clean name. The payer owns a company registered at an address shared with a sanctioned company | HELD, 3 hops | HELD, 3 hops, `PATH_3_HOPS`, `OWNERSHIP_LINK` |
| HIDDEN_PHONE | Clean name. The payer shares a phone with a director of a sanctioned company | HELD, 3 hops | HELD, 3 hops, `PATH_3_HOPS` |
| MULE_RING | Six different senders pay one receiver within 24 hours | AUTO_CLEARED, signal MULE_RING | AUTO_CLEARED, `MULE_RING` |
| STUCK | Instruction sent, no status reply, nothing booked | AUTO_CLEARED, finding STUCK | AUTO_CLEARED, finding STUCK |
| MISSING_LEG | Debit booked, credit missing | AUTO_CLEARED, finding MISSING_LEG | AUTO_CLEARED, finding MISSING_LEG |
| DUPLICATE | The same credit ledger entry delivered twice | AUTO_CLEARED, finding DUPLICATE | AUTO_CLEARED, finding DUPLICATE |
| AMOUNT_MISMATCH | Sent minus received is 25.00 more than the declared fee | AUTO_CLEARED, finding AMOUNT_MISMATCH | AUTO_CLEARED, finding AMOUNT_MISMATCH |
| OUT_OF_ORDER | The status message arrives before the instruction | AUTO_CLEARED, linked | AUTO_CLEARED, linked, no findings |
| CLEAN | Normal payments with a complete chain and no risk links | AUTO_CLEARED | AUTO_CLEARED |

The planted cases and the demo payment ids are in [`docs/planted-cases.md`](docs/planted-cases.md).
Measured times (seed, screening, three-hop walk): see `docs/test-report.md`.
TODO: run `make report` on your machine and commit the file, so the numbers are yours.

## Where the data lives

The Relate store is the committed file **`data/graph.rl`** (one file; the seed JSON is in
`data/seed/`). `make seed` rebuilds both. Stop the backend before running it (one process per
file): `docker compose down`.

## Tech stack

| Part | Tool |
|---|---|
| Backend | FastAPI (Python 3.12), Pydantic |
| Graph | Relate by Neo4j (embedded, single file) |
| Frontend | React, Vite, TypeScript, Cytoscape |
| Run | Docker Compose |
| Payments | PayPal sandbox only |

## Project structure

```
backend/        FastAPI app (app/api, ingest, screening, detect, decision, audit, graph) + tests
frontend/       React + Vite + TypeScript
graph/          Graph schema and named queries (graph/queries)
generator/      Synthetic data generator and loader
scripts/        demo.sh, fresh_clone_check.sh, make_report.py, tamper_demo.py
data/           Relate store file and seed data
docs/           Architecture, demo script, threat model, test report, notes
.github/        CI, CodeQL, Dependabot
```

## Prerequisites

- Docker Desktop (running), for the one-command setup
- Python 3.12 and Node 22+, only if you run the parts without Docker

## Run everything with Docker

```bash
cp .env.example .env
docker compose up --build
```

- App: http://localhost:3000 (shows "Backend health: ok")
- Health check through the app: http://localhost:3000/api/health
- Only the frontend port is published. The backend port stays inside Docker.

Stop it with `docker compose down`. Run in the background with `docker compose up --build -d`
and read logs with `docker compose logs -f backend`.

## Run without Docker (for development)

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
npm install
npm run dev
```

Open http://localhost:5173. Requests to `/api` are proxied to the backend on port 8000.

No backend? Run the UI on built-in synthetic data: `npm run dev:mock` (log in as `analyst` /
`analyst-demo`, then search `hidden` or `clear`). `VITE_GRAPH_VIEW=list` shows the evidence path
as a list only.

## Tests and checks

```bash
make test      # all backend tests; the golden tests seed a fresh store each, so it takes minutes
make lint      # ruff and the frontend type check
make report    # run the tests again and write docs/test-report.md with measured numbers
make tamper    # edit a stored decision on a temporary copy and show the chain check fail
```

The backend tests are grouped:

| Folder | What it checks |
|---|---|
| `backend/tests/golden/` | One test per planted case, through the real API, on a fresh temporary store |
| `backend/tests/hostile/` | Query injection, XXE and entity bombs, forged and repeated webhooks, bad amounts, wrong role |
| `backend/tests/tamper/` | Edit one stored decision or audit event; the chain check must fail and name it |
| `backend/tests/integration/` | The same payment sent five times gives one node |

Tests never touch the committed `data/graph.rl`: each run uses a temporary file.

Lint, security scans and the frontend:

```bash
cd backend && ruff check . && bandit -r app && pip-audit
cd ../frontend && npm run lint && npm test && npm run build
```

| Command | What it does |
|---|---|
| `make demo` | seed, benchmark, start Docker, print URLs, logins and demo payments |
| `make up` / `make down` | `docker compose up --build` / `docker compose down` |
| `make seed` | rebuild the synthetic data and the Relate file |
| `make rollup` | refresh matching and roll-ups on the existing store |
| `make test`, `make lint`, `make report`, `make tamper` | see above |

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
| `GET /audit/verify` | Check the audit hash chain (release and reject events) |

Both chains are tamper-evident, not immutable: someone with write access to the file can still
change data, and the check shows that they did.

A read-only MCP server for agents is described in [`docs/mcp.md`](docs/mcp.md). It is unverified
and is not part of the demo.

## Environment variables

Defined in `.env.example`. Names only here, values live in `.env`.

| Variable | Meaning |
|---|---|
| `JWT_SECRET`, `JWT_TTL_MINUTES` | Login token secret and lifetime |
| `RELATE_MODE`, `RELATE_PATH`, `RELATE_URL` | How the backend reaches Relate (embedded or server) |
| `PAYPAL_BASE_URL`, `PAYPAL_CLIENT_ID`, `PAYPAL_CLIENT_SECRET`, `PAYPAL_WEBHOOK_ID` | PayPal sandbox only |
| `DEMO_MODE` | `local` for development and the demo |
| `ANALYST_PASSWORD`, `ADMIN_PASSWORD` | Demo user passwords (empty means the demo defaults in local mode) |
| `RISK_THRESHOLD`, `MULE_MIN_SENDERS`, `MULE_WINDOW_HOURS` | Screening settings (starting values, tuned on the planted cases) |
| `LOGIN_RATE_LIMIT`, `SCREEN_RATE_LIMIT`, `CORS_ORIGINS`, `MAX_BODY_BYTES` | Hardening settings |

## Security

All data is synthetic and PayPal is sandbox only. Every route needs a login, only analysts can
release or reject, personal data is masked in answers and logs, XML is parsed safely, the webhook
signature is checked before an event is used, and the containers run as non-root with no extra
capabilities. This is a list of measures that can be checked, not a claim that the system is
secure. See [`docs/threat-model.md`](docs/threat-model.md), `docs/security-coverage.md` and
`docs/security-findings.md`.

## CI

On every push GitHub Actions runs ruff, pytest, Bandit, pip-audit, the frontend lint, tests and
build, gitleaks, Trivy and CodeQL. Dependabot opens weekly update pull requests.

## Troubleshooting

| Problem | Fix |
|---|---|
| `failed to connect to the docker API ... docker.sock` | Docker Desktop is not running. Open it, wait for "Engine running", try again. |
| `no such service: #` | You pasted a line with a `# comment` into zsh. Run the command without the comment. |
| `The graph file is in use` when seeding | The backend holds the file. Run `docker compose down`, then seed again. |
| Backend exits with `OperationalError: io error: Permission denied` (Linux) | The backend runs as uid 10001 and must write `data/graph.rl`. Run `chmod -R a+rwX data` once. |
| Port 3000 is already in use | Change `"3000:8080"` in `docker-compose.yml`, or stop the other app. |
| `python3.12: command not found` | Use `python3` if it is 3.12 or newer, or `brew install python@3.12`. |
| Frontend shows "backend not reachable" | Backend is not running. Start Docker, or run uvicorn as in the development section. |
| `ModuleNotFoundError: app` when running pytest | Run it from the `backend` folder, or use `make test`. |
| `Makefile:N: *** missing separator` | Recipe lines in a Makefile must start with a tab, not spaces. |

## Synthetic data and sandbox notice

All people, companies, addresses, phones and trust scores are fake. The bank and ledger sides are
simulated in ISO 20022 style. Only the PayPal side is real, and only in the sandbox. No test calls
the real sandbox: PayPal is mocked or replayed from recorded events.

## License

Apache-2.0. See `LICENSE`.