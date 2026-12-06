# Threat model (STRIDE)

Scope: the React app behind nginx, the FastAPI backend, the Relate graph file, and the PayPal
sandbox webhook. All data is synthetic and PayPal is sandbox only. Only nginx (port 3000) is
published by Docker Compose. The backend and the Relate store are reachable only inside Docker.

## Assets

- Decisions and their hash chain (the proof for each hold).
- Payment status and the audit trail of reviews.
- Personal data in the graph (birth year, city, phone, trust score). All synthetic.
- JWT secret and the analyst and admin passwords.

## Trust boundaries

1. Browser to nginx. 2. nginx to backend. 3. PayPal to the webhook route. 4. Backend to the
   Relate file in `data/`. 5. Uploaded or posted XML and JSON.

## STRIDE

| Threat | Example | Measure | Where |
|---|---|---|---|
| Spoofing | Guess a login, forge a token, forge a PayPal webhook | Passwords come from the environment and are compared in constant time. Tokens are HS256, expire after 15 minutes (maximum 60) and must carry a known role. JWT secret must be 32+ characters outside local mode. Webhook signature is verified before any event is trusted. | `app/auth.py`, `app/config.py`, `app/ingest/paypal_webhook.py` |
| Tampering | Edit a stored decision, inject into a query, XXE or entity bombs in XML, bad amounts | Decisions and audit events are each hash-chained, and `GET /decisions/verify` and `GET /audit/verify` fail after an edit (tamper-evident, not immutable). Queries are named files with parameters only. XML goes through defusedxml with a size cap. Amounts, currencies and ids are validated by Pydantic models and extra fields are refused. Request bodies over 1 MB get 413. | `app/decision/chain.py`, `app/audit/chain.py`, `app/graph/client.py`, `app/ingest/` , `app/security.py` |
| Repudiation | An analyst denies releasing a hold | Every release or reject writes an `AuditEvent` with the actor and time, linked into an audit hash chain (`GET /audit/verify`). The decision itself is never rewritten. | `app/api/routes.py`, `app/audit/chain.py` |
| Information disclosure | Personal data in logs, errors or answers; stack traces; secrets in git | Answers show birth year and city only; addresses and phones on a path are shown as "Address" and "Phone". Logs pass a masking filter. Errors are JSON with fixed messages and never echo submitted values. Secrets live in `.env` (ignored), and gitleaks, Trivy and CodeQL scan the repo. Security headers and CSP are set in nginx and in a FastAPI middleware. | `app/logging_utils.py`, `app/errors.py`, `app/api/explain.py`, `frontend/nginx.conf` |
| Denial of service | Login floods, screening floods, huge bodies, slow queries | slowapi limits login (5/min) and screening (30/min) per client address, and nginx adds its own limits. Body caps in nginx and the backend. Every graph query has a row limit and a timeout. One API worker, because Relate locks its file. | `app/security.py`, `frontend/nginx.conf`, `app/graph/client.py` |
| Elevation of privilege | An admin or a stranger releases a hold, a caller reaches ingest | Deny by default: every route needs a token. Only `analyst` can release or reject. Outside local mode ingest needs the `admin` role, and nginx returns 403 for `/api/ingest/` from outside. CORS lists exact origins (none by default). Containers run as a non-root user, drop all capabilities and set `no-new-privileges`. | `app/auth.py`, `app/deps.py`, `docker-compose.yml`, Dockerfiles |

## Known gaps

- `DEMO_MODE=local` skips the ingest login so the generator and tests can load data. Use any
  other mode, with real secrets, for anything shared. nginx blocks ingest from outside either way.
- Tokens are not revocable before they expire. The short lifetime is the mitigation.
- Demo passwords (`analyst-demo`, `admin-demo`) work only in local mode.
- Login rate limits are kept in memory, so they reset on restart and are per process.
- The Relate library cannot cancel a running query. A timeout frees the caller, but the query may
  finish in the background.

## Scans (CI)

ruff, pytest, Bandit, pip-audit, gitleaks (`ci.yml`); CodeQL (`codeql.yml`); Trivy for files and
both images, and OWASP ZAP baseline against the running stack (`security.yml`); Dependabot and
GitHub secret scanning for updates and leaked tokens.

## Where to check each measure

See `docs/security-coverage.md` (measure, file and test) and `docs/security-findings.md`
(what was found, what is fixed, what is still open). None of this is a claim that the system
is secure; it is a list of measures that can be checked.