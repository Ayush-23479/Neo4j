<h1 align="center">GlassRail</h1>

<p align="center">
  <b>Explainable payment holds: a payment is held only when we can show you why.</b>
</p>

<p align="center">
  <i>A risk score is not a reason. A graph path is.</i>
</p>

<p align="center">
  <a href="https://github.com/alwaysalearner1234/corridorguardai"><img src="https://img.shields.io/badge/GitHub-GlassRail-181717?style=for-the-badge&logo=github&logoColor=white" alt="GitHub"></a>
  <a href="https://neo4j.com/labs/genai-ecosystem/relate/"><img src="https://img.shields.io/badge/Hackathon-Relate%20by%20Neo4j-018BFF?style=for-the-badge&logo=neo4j&logoColor=white" alt="Relate by Neo4j Hackathon"></a>
  <a href="./LICENSE"><img src="https://img.shields.io/badge/License-Apache%202.0-2EA44F?style=for-the-badge" alt="Apache 2.0 License"></a>
</p>

<p align="center">
  <img src="https://img.shields.io/badge/Relate-embedded%20graph-018BFF?style=flat-square&logo=neo4j&logoColor=white" alt="Relate">
  <img src="https://img.shields.io/badge/FastAPI-009688?style=flat-square&logo=fastapi&logoColor=white" alt="FastAPI">
  <img src="https://img.shields.io/badge/React-61DAFB?style=flat-square&logo=react&logoColor=black" alt="React">
  <img src="https://img.shields.io/badge/TypeScript-3178C6?style=flat-square&logo=typescript&logoColor=white" alt="TypeScript">
  <img src="https://img.shields.io/badge/Docker-2496ED?style=flat-square&logo=docker&logoColor=white" alt="Docker">
  <img src="https://img.shields.io/badge/PayPal-Sandbox-003087?style=flat-square&logo=paypal&logoColor=white" alt="PayPal Sandbox">
</p>

<p align="center">
  <b>All data is synthetic · PayPal Sandbox only · No real money, people, watchlists or credit data</b>
</p>


<p align="center">
  <img src="docs/assets/glassrail-banner.jpg" alt="GlassRail: Explainable Payment Holds" width="100%">
</p>

---

## Overview

When a cross-border payment is held, two people are left guessing: the customer who asks
**"where is my money?"**, and the analyst who sees a risk score with nothing behind it.

> **What if every hold came with its proof, and the same graph could also say where the payment is now?**

GlassRail screens each payment two ways, draws the evidence as a path in one Relate graph, and
writes the reason in plain English. The same graph matches PayPal sandbox events, bank messages
and ledger entries to one payment and flags the ones that are stuck, missing a leg, duplicated or
mismatched.

**The core idea:** keep the proof, say why in plain words, and never let a hold be a black box.

| | |
|---|---|
| **Problem** | A similar name causes a false alarm. A clean name behind a shared address or phone slips through. A held payment has no visible reason. Nobody can see where the money is. |
| **Task** | Build a payment screening and tracking layer on one Relate graph that holds only with proof, clears false alarms, and tracks every payment across PayPal, bank and ledger records. |
| **Actions** | Name check plus a three-hop graph walk, a transparent score, an analyst review queue, template-built plain-English reasons, UETR matching, four lineage detectors, and two hash chains for decisions and reviews. |
| **Results** | Ten planted cases pass through the real API on a fresh graph, and a full suite of 237 tests passed in the last `make report` run (golden, hostile-input, tamper and idempotency tests included). Timings are our own, single run, one machine: see [`docs/test-report.md`](./docs/test-report.md). This is test evidence on synthetic data, not production evidence. |

---

## Project Links

| Resource | Link |
|---|---|
| Source code | [github.com/alwaysalearner1234/corridorguardai](https://github.com/alwaysalearner1234/corridorguardai) |
| Video walkthrough | _Add the published demo video URL_ |
| Hackathon | [Relate by Neo4j](https://neo4j.com/labs/genai-ecosystem/relate/) |
| Test report | [`docs/test-report.md`](./docs/test-report.md) |
| Planted cases | [`docs/planted-cases.md`](./docs/planted-cases.md) |

### Try it in 90 seconds

```bash
cp .env.example .env
make demo
```

1. Open http://localhost:3000 and sign in as `analyst` / `analyst-demo` (local demo mode, synthetic users).
2. `make demo` prints three payment ids. Paste the **FALSE_ALARM** id into the search box: cleared, 0 hops.
3. Search **HIDDEN_ADDRESS**: held. Open the red path and read the plain-English reason. Open the review queue and release it.
4. Search **STUCK**: the timeline shows the instruction was sent and nothing followed.
5. Run `make tamper`: it edits one stored decision on a temporary copy, and the chain check fails and names the record.

---

## How It Works

```mermaid
flowchart LR
    P[Payment in] --> N[Name check against synthetic watchlist]
    N --> W[Three-hop walk: ownership, director, address, phone]
    W --> S[Score]
    S -->|below 50| A[AUTO-CLEAR]
    S -->|50 or more| H[HOLD]
    H --> AN[Analyst: release or reject]
    A --> D[Decision + plain-English reason]
    H --> D
    AN --> AU[Audit event, hash-chained]
```

```mermaid
flowchart LR
    PP[PayPal sandbox event] --> M[Match by UETR]
    BM[Bank message, ISO 20022 style, simulated] --> M
    LE[Ledger entry, simulated] --> M
    M --> DET[Detectors: STUCK, MISSING_LEG, DUPLICATE, AMOUNT_MISMATCH]
    M --> T[Timeline]
    DET --> T
```

> **Design rule:** the stored graph path decides and explains. The sentence is a fixed template, not AI, so the same payment always gets the same reason.

### The sentence an analyst reads

> Held: Marta Voss is 3 hops from Orlin Freight Group: an ownership link with Northwind Trading Ltd, a registered address, which is also the address of Orlin Freight Group.

---

## Features

| Capability | What it does |
|---|---|
| 🔎 **Name check** | Compares the payee with a synthetic watchlist. A similar name with a different birth year and country is a false alarm and is cleared. |
| 🕸️ **Three-hop walk** | One Relate query follows ownership, director, address, phone and past-payment links up to three hops to a sanctioned entity. |
| 🧮 **Transparent score** | Path length, ownership link, name match, mule-ring signal and low trust score add up to 0 to 100. Hold at 50 or more. Weights are starting values, tuned on the planted cases. |
| 🧑‍⚖️ **Analyst review** | A hold is a recommendation. Only the `analyst` role releases or rejects, and only a held payment. |
| 🗺️ **Evidence graph** | The path is drawn with Cytoscape (red path, labeled links), with an ordered list as the accessible fallback. |
| 📍 **Lineage and timeline** | PayPal sandbox events, simulated bank messages and ledger entries on one timeline, matched by UETR, then end-to-end id, PayPal custom id, and last by amount and time. |
| 🚨 **Four detectors** | STUCK (no reply in 30 minutes), MISSING_LEG, DUPLICATE and AMOUNT_MISMATCH, each saved as a finding with the records that prove it. |
| 🔐 **Two hash chains** | Decisions and analyst reviews are chained by SHA-256. `GET /decisions/verify` and `GET /audit/verify` fail and name the record after an edit. |
| 🎭 **Masked answers** | Birth year and city only. Addresses and phones on a path show as "Address" and "Phone". |

---

## Duplicate and Out-of-Order Protection

| Situation | What happens |
|---|---|
| The same payment is sent five times | One node. Records are merged on a unique key, and a repeat returns the first result. |
| A bank message arrives before its payment | A stub payment is created, then filled in when the real one arrives. |
| A record has no payment yet | It stays unmatched until it can be linked, and is never linked to two payments. |
| The same ledger entry is delivered twice | One node, and the DUPLICATE detector reports it from the raw ingest count. |

---

## Why Relate

- **Mode: embedded, single file.** Relate runs as a library inside the FastAPI process and keeps everything in one committed file, **`data/graph.rl`** (`RELATE_MODE=embedded`). No second service: the whole demo is one Docker Compose. What was verified, and why this mode: [`docs/relate-notes.md`](./docs/relate-notes.md).
- **One query for the walk.** A variable-length path over mixed link types (`OWNS`, `DIRECTOR_OF`, `REGISTERED_AT`, `SHARES_PHONE`, `SENT_FUNDS_TO`) with a depth limit of 3.
- **Unique keys** on payment UETR, event id, message id, ledger entry id and more keep the graph free of copies.
- **Decisions and audit events are nodes** in two hash chains.
- **Every query is a named file** in `graph/queries/`, run with parameters only. No query text is built from input.
- **One process per Relate file**, so the API runs with one worker and one thread owns the connection.

The graph model (parties, addresses, phones, bank accounts, sanctioned entities, payments, PayPal events, bank messages, ledger entries, decisions, findings, audit events) is documented in [`graph/README.md`](./graph/README.md).

---

## Planted Cases and Results

The seed (`generator/generate.py`, seed 42) plants ten cases. Each is screened through the real API on a fresh temporary Relate file. All results are **simulated** (synthetic data, PayPal mocked or replayed from recorded events).

| Case | What is planted | Result |
|---|---|---|
| FALSE_ALARM | Common name matches a watchlist entry; birth year, country, address and history differ | AUTO_CLEARED, 0 hops |
| HIDDEN_ADDRESS | Clean name; payer owns a company registered at an address shared with a sanctioned company | HELD, 3 hops |
| HIDDEN_PHONE | Clean name; payer shares a phone with a director of a sanctioned company | HELD, 3 hops |
| MULE_RING | Six different senders pay one receiver within 24 hours | AUTO_CLEARED, signal MULE_RING |
| STUCK | Instruction sent, no status reply, nothing booked | finding STUCK |
| MISSING_LEG | Debit booked, credit missing | finding MISSING_LEG |
| DUPLICATE | The same credit ledger entry delivered twice | finding DUPLICATE |
| AMOUNT_MISMATCH | Sent minus received is 25.00 more than the declared fee | finding AMOUNT_MISMATCH |
| OUT_OF_ORDER | The status message arrives before the instruction | linked, no findings |
| CLEAN | Normal payments, complete chain, no risk links | AUTO_CLEARED, no findings |

---

## Quick Start

**Requirements:** Docker Desktop (running), Python 3 and `make` (one-time seed step), Git. Node.js 22+ only for development without Docker.

### 1. Prepare and run

```bash
git clone https://github.com/alwaysalearner1234/corridorguardai.git
cd corridorguardai
cp .env.example .env        # fake placeholders only; never commit a real .env
make demo                   # seed, benchmark, start Docker, wait for /health, print URLs
```

- App: [http://localhost:3000](http://localhost:3000)
- Health: [http://localhost:3000/api/health](http://localhost:3000/api/health)
- Only the frontend port is published. The backend stays inside Docker.
- Stop with `docker compose down`.

Check that a fresh clone works, using only committed files (commit first):

```bash
bash scripts/fresh_clone_check.sh
```

| Command | What it does |
|---|---|
| `make demo` | seed, benchmark, start Docker, print URLs, logins and demo payments |
| `make test` | all backend tests (the golden tests seed a fresh store each, so it takes minutes) |
| `make report` | run the tests again and write `docs/test-report.md` with measured numbers |
| `make tamper` | edit a stored decision on a temporary copy and show the chain check fail |
| `make seed` / `make rollup` | rebuild the synthetic data and Relate file / refresh matching and roll-ups |
| `make up` / `make down` | `docker compose up --build` / `docker compose down` |
| `make lint` | ruff and the frontend type check |

<details>
<summary><b>Run without Docker (development)</b></summary>

<br>

```bash
# backend
cd backend
python3 -m venv .venv && source .venv/bin/activate
pip install -e ".[dev]"
uvicorn app.main:app --reload       # http://localhost:8000/docs

# frontend (second terminal; Node 22+)
cd frontend
npm install
npm run dev                         # http://localhost:5173
```

No backend? `npm run dev:mock` runs the UI on built-in synthetic data (log in as `analyst` / `analyst-demo`, then search `hidden` or `clear`). `VITE_GRAPH_VIEW=list` shows the evidence path as a list only.

</details>

<details>
<summary><b>Troubleshooting</b></summary>

<br>

| Problem | Fix |
|---|---|
| `failed to connect to the docker API ... docker.sock` | Docker Desktop is not running. Open it, wait for "Engine running", try again. |
| `Bind for 0.0.0.0:3000 failed: port is already allocated` | Another copy is running. `docker compose down` in the other folder, or stop the app using port 3000. |
| `The graph file is in use` when seeding | The backend holds the file. Run `docker compose down`, then seed again. |
| Backend exits with `Permission denied` on `data/graph.rl` (Linux) | The backend runs as uid 10001. Run `chmod -R a+rwX data` once. |
| `Makefile:N: *** missing separator` | Recipe lines in a Makefile must start with a tab, not spaces. |
| `no such service: #` | You pasted a line with a `# comment` into zsh. Run it without the comment. |
| Frontend shows "backend not reachable" | Start Docker, or run uvicorn as in the development section. |
| `ModuleNotFoundError: app` when running pytest | Run it from the `backend` folder, or use `make test`. |

</details>

---

## Environment Variables

Defined in `.env.example`. Names only here; values live in `.env`. All PayPal values are **sandbox** values.

| Variable | Purpose |
|---|---|
| `JWT_SECRET`, `JWT_TTL_MINUTES` | Login token secret (32+ characters outside local mode) and lifetime |
| `RELATE_MODE`, `RELATE_PATH`, `RELATE_URL` | How the backend reaches Relate (embedded, `./data/graph.rl`) |
| `PAYPAL_BASE_URL`, `PAYPAL_CLIENT_ID`, `PAYPAL_CLIENT_SECRET`, `PAYPAL_WEBHOOK_ID` | PayPal sandbox only. The app refuses to start outside local mode with a non-sandbox URL. |
| `DEMO_MODE` | `local` for development and the demo |
| `ANALYST_PASSWORD`, `ADMIN_PASSWORD` | Demo user passwords (empty means the demo defaults in local mode only) |
| `RISK_THRESHOLD`, `MULE_MIN_SENDERS`, `MULE_WINDOW_HOURS` | Screening settings (starting values) |
| `LOGIN_RATE_LIMIT`, `SCREEN_RATE_LIMIT`, `CORS_ORIGINS`, `MAX_BODY_BYTES` | Hardening settings |

---

## API and Login

Interactive docs are served at `/docs`. Log in with `POST /auth/login`. Tokens are short lived and carry the role. Every route needs a token, and only the `analyst` role can release or reject.

| Route | Purpose |
|---|---|
| `GET /payments/lookup?q=` | Find a payment by UETR, end-to-end id or a PayPal, bank or ledger id |
| `POST /payments/{uetr}/screen` | Screen once (a repeat returns the first decision) and run the detectors |
| `GET /payments/{uetr}/lineage` | Payment, timeline, findings and decision with its plain-English reason |
| `GET /payments/{uetr}/decision` | The decision and its masked evidence path |
| `GET /review/queue` | Held payments |
| `POST /payments/{uetr}/review` | `{"action": "release" \| "reject"}` (analyst only) |
| `GET /decisions/verify` | Check the decision hash chain |
| `GET /audit/verify` | Check the audit hash chain |

A read-only MCP server for agents is described in [`docs/mcp.md`](./docs/mcp.md). It is unverified and is not part of the demo.

---

## Testing

```bash
make test        # all backend tests
make report      # tests again, plus planted cases and measured times, into docs/test-report.md
```

| Folder | What it checks |
|---|---|
| `backend/tests/golden/` | One test per planted case, through the real API, on a fresh temporary store |
| `backend/tests/hostile/` | Query injection, XXE and entity-bomb XML, forged and repeated webhooks, bad amounts, wrong role |
| `backend/tests/tamper/` | Edit one stored decision or audit event; the chain check must fail and name it |
| `backend/tests/integration/` | The same payment sent five times gives one node |

Tests never touch the committed `data/graph.rl`; each run uses a temporary file.

<details>
<summary><b>Lint, scans and frontend checks</b></summary>

<br>

```bash
cd backend && ruff check . && bandit -r app -ll && pip-audit
cd ../frontend && npm run lint && npm test && npm run build
```

</details>

### Verified results

| Check | Status |
|---|---|
| Full backend suite (`make report`, last run) | **237 of 237 passed** (golden 12, hostile 21, tamper 3, integration 2, rest unit and API) |
| Planted cases through the real API | **10 of 10 as expected** |
| Fresh-clone check with Docker (`scripts/fresh_clone_check.sh`, run on a Mac) | **Passed**: seeded, `/health` ok |
| Seed into a fresh store | 3.4 s (single run, one machine) |
| Three-hop walk on the demo parties | 0.1 to 0.2 ms after a warm-up pass (single run, one machine) |
| Screening call through the API | 3.6 to 6.1 ms (single run, one machine) |
| PayPal sandbox calls from automatic tests | **None.** PayPal is mocked or replayed. |

> These are engineering test results on synthetic data from our own runs. They are not a claim of production volume, and the timings are not compared with any other system.

---

## Real vs Simulated

| Real implementation | Simulated or not claimed |
|---|---|
| Relate graph, three-hop walk and scoring | Watchlist, people, companies and trust scores are all synthetic |
| FastAPI routes, login and roles | Bank messages and ledger entries are simulated in ISO 20022 style |
| PayPal sandbox client and webhook signature check | Automatic tests use a mocked PayPal or recorded events, not live sandbox calls |
| Decision and audit hash chains | Chains are tamper-evident, not immutable |
| Parsing of bank messages with defusedxml | Production readiness is not claimed |

---

## Security and Known Limitations

**Current controls:** every route needs a token, analyst-only reviews, constant-time password comparison, short-lived tokens, PayPal webhook signature checked before anything is stored, named queries with parameters only, safe XML parsing with a size cap, validated amounts and ids, request-size limits, rate limits, strict CORS, security headers and a content security policy, masked personal data in answers and logs, non-root containers with all capabilities dropped, and scans in CI (ruff, pytest, Bandit, pip-audit, gitleaks, CodeQL, Trivy).

This is a list of measures that can be checked, not a claim that the system is secure. See [`docs/threat-model.md`](./docs/threat-model.md), [`docs/security-coverage.md`](./docs/security-coverage.md) and [`docs/security-findings.md`](./docs/security-findings.md).

**Known limitations:**

- `DEMO_MODE=local` skips the ingest login so the generator and tests can load data. nginx blocks `/api/ingest/` from outside. Never use local mode on a shared host.
- Tokens cannot be revoked before they expire (15 minute lifetime).
- Login rate limits live in memory and reset on restart.
- Relate cannot cancel a running query. A timeout frees the caller, but the query may finish in the background.
- The backend container filesystem is not read-only yet.
- `relate serve` (MCP) is unverified and bypasses masking. It is not part of the demo.
- Someone with write access to the Relate file can change data. The chain check shows that they did; it does not stop them.

**GlassRail does not claim:** that the system is secure, real money movement, use of any real watchlist or customer data, speed compared with other systems, or any statistic about false alarms.

---

## Roadmap

- [x] Synthetic data generator with ten planted cases
- [x] Ingestion with duplicate protection, ISO 20022 reader, PayPal sandbox connection
- [x] Matching by UETR, name check, three-hop walk, scoring and decision chain
- [x] Lineage detectors and timeline
- [x] API, React app, evidence graph, security hardening
- [x] Golden, hostile, tamper and idempotency tests, audit chain, one-command demo
- [x] Fresh-clone check passed with Docker
- [ ] Publish the demo video and add the link
- [ ] Submit on Devpost by 10 Dec
- [ ] Run one manual PayPal sandbox transaction through the webhook end to end
- [ ] Make the backend container filesystem read-only
- [ ] Verify the read-only MCP server

---

## Repository Structure

```text
GlassRail/
├── backend/                 FastAPI app (api, ingest, screening, detect, decision, audit, graph) and tests
├── frontend/                React + Vite + TypeScript app with the evidence graph
├── graph/                   Graph schema and named queries (graph/queries)
├── generator/               Synthetic data generator and loader
├── scripts/
│   ├── demo.sh              One-command demo (make demo)
│   ├── fresh_clone_check.sh Clone, set up and run from committed files only
│   ├── make_report.py       Builds docs/test-report.md (make report)
│   └── tamper_demo.py       Edit a decision, show the failed chain check (make tamper)
├── data/
│   ├── graph.rl             The committed Relate store
│   └── seed/                Synthetic seed JSON and the answer key
├── docs/                    Test report, planted cases, threat model, Relate and PayPal notes
├── .github/                 CI, CodeQL, security scans, Dependabot
├── docker-compose.yml
├── Makefile
├── .env.example
├── LICENSE
└── README.md
```

## Documentation

| Document | Purpose |
|---|---|
| [`graph/README.md`](./graph/README.md) | Graph data dictionary |
| [`docs/planted-cases.md`](./docs/planted-cases.md) | The ten planted cases and the demo payment ids |
| [`docs/test-report.md`](./docs/test-report.md) | Test results and measured times from `make report` |
| [`docs/relate-notes.md`](./docs/relate-notes.md) | What was verified about Relate, and what was not |
| [`docs/paypal-notes.md`](./docs/paypal-notes.md) | PayPal sandbox facts used by the project |
| [`docs/threat-model.md`](./docs/threat-model.md) | STRIDE threat model |
| [`docs/security-coverage.md`](./docs/security-coverage.md) | Each security measure, where it lives and the test that checks it |
| [`docs/security-findings.md`](./docs/security-findings.md) | What was found, what is fixed, what is open |
| [`docs/mcp.md`](./docs/mcp.md) | Read-only MCP server plan (unverified) |

---

### 👩‍💻 Lidiya

**Software Developer · API · Frontend · Application Security · Co-builder of GlassRail**

- Built the API layer: login with analyst and admin roles, the screening, lineage, review and verification routes, and the template-built plain-English explanations.

- Built the React app: search, payment page with decision card and timeline, review queue, and the Cytoscape evidence graph with an accessible list fallback.

- Led security hardening: rate limits, request-size limits, security headers and CSP, strict CORS, masked logs, hardened containers, and the CI security scans, with a threat model and coverage table.

<table>
<tr>
<td width="60">
<a href="https://github.com/alwaysalearner1234" title="GitHub">
<img src="https://img.icons8.com/ios-glyphs/48/ffffff/github.png"
     width="32" height="32" alt="GitHub">
</a>
</td>
</tr>
</table>

---

### Ayush Verma

**Lead Software Developer · Backend Systems · Graph Data · Co-builder of GlassRail**

- Set up the project and the build plan: repository layout, Docker Compose, CI, and the graph schema with unique constraints, and drove the work as ordered tasks, each with its own branch, tests and review.

- Built the data path on Relate: the seeded synthetic world with ten planted cases, ingestion with duplicate protection, the ISO 20022 reader, the PayPal sandbox connection, and matching of records to payments by UETR.

- Built the screening and detection core: name matching, the three-hop walk, the transparent score, the decision hash chain, and the four lineage detectors with the timeline.

- Built the proof: golden, hostile-input, tamper and idempotency tests, the audit hash chain and `/audit/verify`, the one-command demo, the fresh-clone check, the test report generator, and the README and docs. Reviewed pull requests, including the API, UI and security work.

<table>
<tr>

<td width="60">
<a href="https://www.linkedin.com/in/ayush-verma-1112a0260/" title="LinkedIn">
<img src="https://img.icons8.com/color/48/linkedin.png"
     width="32"
     height="32"
     alt="LinkedIn">
</a>
</td>

<td width="60">
<a href="mailto:ayushverma19171051@gmail.com" title="Email">
<img src="https://img.icons8.com/color/48/gmail-new.png"
     width="32"
     height="32"
     alt="Email">
</a>
</td>

<td width="60">
<a href="https://github.com/Ayush-23479" title="GitHub">
<img src="https://img.icons8.com/ios-glyphs/48/ffffff/github.png"
     width="32"
     height="32"
     alt="GitHub">
</a>
</td>

</tr>
</table>

---

## License

Released under the [Apache License 2.0](./LICENSE).

<p align="center">
  <b>Hold with proof. Explain in plain words. Know where the money is.</b><br>
  <sub>Built with care for the Relate by Neo4j Hackathon. All data is synthetic. PayPal is sandbox only.</sub>
</p>