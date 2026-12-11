# Architecture

GlassRail holds a payment only when it can show why. Everything runs in one Docker Compose with one
published port. All data is synthetic. PayPal is sandbox only.

## 1. System at a glance

```mermaid
flowchart LR
    B[Browser] -->|:3000| N[nginx + React app]
    N -->|/api/*| API[FastAPI, one worker]
    API --> R[(Relate embedded, data/graph.rl)]
    PP[PayPal sandbox webhook] -->|/api/webhook only| N
    S[Seeder: generator/] -->|writes before start| R
```

| Part | What it is | Notes |
|---|---|---|
| Frontend | React 18, Vite, TypeScript, MUI, Cytoscape, react-router | Static files served by nginx. Read-only container. |
| nginx | Reverse proxy and security headers | Only published port (3000). Rate limits, strict CSP, request size limits. |
| Backend | FastAPI | Not published to the host. One worker, one thread owns the Relate connection. |
| Graph | Relate in embedded mode | One file, `data/graph.rl`. Schema in `graph/schema.cypher`, queries in `graph/queries/*.cypher`. |
| Seed | `generator/generate.py` (seed 42) and `loader.py` | Ten planted cases, run by `make demo`. |

## 2. Backend modules

| Module | Job |
|---|---|
| `screening/` | Name check (`names.py`), three-hop walk (`walk.py`), masked profiles (`profile.py`), benchmark (`bench.py`). |
| `decision/` | Score (`scoring.py`), decide (`decide.py`), decision hash chain (`chain.py`), routes (`router.py`). |
| `detect/` | Match records to a payment (`matcher.py`), four detectors (`detectors.py`), timeline, runner. |
| `ingest/` | Payment, PayPal event, ISO 20022 bank message (JSON and XML), ledger entry, webhook. Idempotent. |
| `audit/` | Analyst review events and their hash chain. |
| `api/` | Read routes (`/payments`, `/stats`, lookup, lineage, review queue, parties) and plain-English `explain.py`. |
| `auth.py`, `users.py` | JWT sign-in, viewer sign-up (bcrypt), roles. |
| `security.py`, `errors.py`, `logging_utils.py` | Headers, rate limits, safe error bodies, log hygiene. |

## 3. How a payment is decided

1. **Ingest.** A payment, PayPal sandbox event, bank message or ledger entry is merged on a unique key. A repeat returns the first result (idempotency key). An early record creates a stub payment that is filled in later.
2. **Match.** Records join one payment by UETR, then end-to-end id, then PayPal custom id, last by amount and time.
3. **Screen.** The payee name is compared with the synthetic watchlist, then one Relate query walks up to 3 hops over `OWNS`, `DIRECTOR_OF`, `REGISTERED_AT`, `SHARES_PHONE`, `SENT_FUNDS_TO`.
4. **Score.** Points add up and are capped at 100. Hold at 50 or more (`RISK_THRESHOLD`).

| Signal | Points |
|---|---|
| Path of 1 / 2 / 3 hops | 80 / 60 / 50 |
| Ownership link on the path | +10 |
| Name confirmed / unconfirmed | +70 / +25 |
| Mule ring | +15 |
| Low trust (below 450) | +10 |

5. **Explain.** A fixed template turns the stored path into a sentence. It is not AI, so the same payment always gets the same reason.
6. **Decide.** `AUTO_CLEARED` or `HELD`. The decision is a node in the decision hash chain.
7. **Review.** An analyst releases or rejects a held payment. The review is a node in the audit hash chain.
8. **Detect.** STUCK, MISSING_LEG, DUPLICATE and AMOUNT_MISMATCH are saved as findings with the records that prove them. An analyst can re-run them for one payment.

## 4. Graph model

Nodes: Party (Person or Company), Address, Phone, BankAccount, SanctionedEntity, Payment, PayPalEvent, BankMessage, LedgerEntry, Decision, Finding, AuditEvent, Idempotency, AppUser.
Every node type has a unique key (for example `Payment.uetr`). Full dictionary: [`graph/README.md`](../graph/README.md).

Only five relationship types are hops. Candidate-name links and screening links are never followed by the walk.

## 5. Tamper evidence

Decisions and reviews each form a chain: every record stores the SHA-256 of its content plus the previous hash.
`GET /decisions/verify` and `GET /audit/verify` re-compute the chain and name the first broken record.
`make tamper` edits one decision on a temporary copy and shows the check fail.

## 6. Roles and access

| Role | Can do |
|---|---|
| viewer | Self-registers. Search, read the explanation, graph, timeline, verify the chains, use demo scenarios. Cannot release or reject. |
| analyst | Everything a viewer can, plus release or reject a held payment and re-run detectors. |
| admin | Analyst rights for reading, plus the Sandbox ingest page. In local demo mode, ingest needs the admin token. |

Sign-in tokens (JWT, HS256, 15 minutes by default) live in browser memory only. They are never put in localStorage or cookies, so a reload signs you out by design.

## 7. API surface

| Method and path | Who | Purpose |
|---|---|---|
| `POST /auth/login`, `POST /auth/register` | public | Sign in. Create a read-only viewer (capped, rate limited). |
| `GET /health` | public | Liveness. |
| `GET /stats` | signed in | Counts by status. |
| `GET /payments`, `GET /payments/lookup` | signed in | List with paging, find by UETR or any record id. |
| `GET /graph/neighborhood` | signed in | Masked nodes and links around one party (1 to 3 hops, 60 nodes). Powers the Graph explorer and the mule-ring graph. |
| `GET /payments/{uetr}/decision`, `/lineage` | signed in | Reason and path, timeline and findings. |
| `POST /payments/{uetr}/screen` | signed in | Screen a payment. |
| `POST /payments/{uetr}/detect` | analyst | Re-run the detectors. |
| `POST /payments/{uetr}/review` | analyst | Release or reject a held payment. |
| `GET /review/queue`, `GET /parties/{id}` | signed in | Held payments, masked party profile. |
| `GET /decisions/verify`, `GET /audit/verify` | signed in | Check the hash chains. |
| `POST /ingest/payment`, `/paypal-event`, `/bank-message`, `/bank-message-xml`, `/ledger-entry` | admin | Add records (the UI reaches them through `/api/sandbox/ingest/`). |
| `POST /ingest/paypal/webhook` | PayPal sandbox | Signed webhook. The only ingest path open on `/api/ingest/`. |

## 8. Security design (short)

- Named Cypher files, parameters only. No query text is built from input.
- Strict CSP: `default-src 'self'`, no external scripts, fonts or images. `style-src` allows inline styles because MUI injects them (accepted and documented in `docs/security-findings.md`).
- Personal data masked: birth year, city and last phone digits only.
- Rate limits on login, register and API in nginx and the backend. Request body limits.
- Containers drop all capabilities, run with `no-new-privileges`, with memory, CPU and process limits. Backend is not published.
- No raw API HTML is ever rendered. Errors return safe bodies.
- Trivy and CI scans run on every push.

What is and is not covered: [`threat-model.md`](./threat-model.md) and [`security-coverage.md`](./security-coverage.md).

## 9. Design decisions

| Decision | Why |
|---|---|
| Relate embedded, one file | One service, simple demo, easy to reset. Cost: one process per file, so one API worker. |
| Fixed-template reasons, not an LLM | Same input, same reason. Nothing to hallucinate. |
| Hold only with a path | A score alone is not a reason. No path, no hold. |
| Two hash chains | Decisions and reviews can be checked on their own. |
| Token in memory | Avoids token theft from storage. Trade-off: reload signs you out. |

## 10. Known limits

- Synthetic data only. Timings are single-run on one machine.
- Weights are starting values tuned on the ten planted cases.
- The UI keeps a copy of the score table for display. The server score always wins.
- The MCP server is read-only and not part of the demo (see [`mcp.md`](./mcp.md)).
