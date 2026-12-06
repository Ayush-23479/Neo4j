# Security coverage (Task 18)

Each measure from the security table of the build plan, where it lives, and the test that
checks it. "Tested" means a test fails if the measure is removed. "Config" means it is
checked by CI or by reading the file, not by a unit test.

| # | Measure | Where | Check | Status |
|---|---|---|---|---|
| 1 | Every API route needs a token (deny by default) | `app/deps.py`, `app/auth.py` | `tests/test_route_auth_walk.py` walks every OpenAPI route | Tested |
| 2 | Only analysts release or reject; admin cannot | `app/api/routes.py` | `test_only_analysts_release_or_reject_and_it_is_audited` | Tested |
| 3 | Forged or expired token is refused | `app/auth.py` | `test_everything_needs_a_token` (forged token), `test_jwt_required_outside_local` | Tested |
| 4 | Login rate limit (429 after the limit) | `app/security.py` (slowapi) | `test_security_headers_cors_rate_limit_and_size` | Tested |
| 5 | Screening rate limit | `app/security.py` | same config path as 4 | Config |
| 6 | Request body cap (1 MB, 256 KB for XML) | `app/security.py`, `app/ingest/limits.py` | the 413 check in the test above, `tests/test_ingest.py` | Tested |
| 7 | Security headers (nosniff, DENY, CSP, referrer, permissions) | `app/security.py`, `frontend/nginx.conf` | header asserts in the test above | Tested (API), Config (nginx) |
| 8 | Strict CORS (exact origins, none by default) | `app/security.py`, `.env.example` `CORS_ORIGINS` | evil origin gets no allow header | Tested |
| 9 | Input validation (amount > 0, currency allow-list, id and string lengths, extra fields refused) | `app/ingest/models.py` | `tests/test_ingest.py`, `tests/hostile/test_hostile_inputs.py` | Tested |
| 10 | XML safety (defusedxml, size cap) | `app/ingest/iso20022.py` | `tests/test_iso20022.py` | Tested |
| 11 | Named queries only, parameters only | `app/graph/client.py` | `tests/test_graph_client.py` | Tested |
| 12 | No personal data or secrets in logs | `app/logging_utils.py` | `tests/test_logging.py`, `tests/test_pii_in_logs.py`, `test_wrong_login_is_not_logged_with_the_password` | Tested |
| 13 | Errors are fixed JSON, never echo input | `app/errors.py` | `tests/test_pii_in_logs.py` (response text) | Tested |
| 14 | Decision chain is tamper-evident | `app/decision/chain.py` | `tests/test_decision.py`, `tests/tamper/test_tamper_evidence.py`, `GET /decisions/verify` | Tested |
| 14b | Audit chain (release and reject events) is tamper-evident | `app/audit/chain.py` | `tests/tamper/test_tamper_evidence.py`, `GET /audit/verify` | Tested |
| 15 | PayPal calls go to the sandbox only | `app/ingest/paypal_client.py` | `tests/test_paypal.py` | Tested |
| 16 | Webhook signature checked before use | `app/ingest/paypal_webhook.py` | `tests/test_paypal.py` | Tested |
| 17 | Token kept in memory only in the browser | `frontend/src/api/client.ts` | read the file: no `localStorage`, no cookie | Config |
| 18 | No `dangerouslySetInnerHTML`, labels rendered as text | `frontend/src` | `grep -rn dangerouslySetInnerHTML frontend/src` returns nothing | Config |
| 19 | Containers: non-root, no capabilities, `no-new-privileges`, memory, CPU and process limits | `docker-compose.yml`, Dockerfiles | CI Trivy config scan | Config |
| 20 | Only the frontend port is published | `docker-compose.yml` | read the file | Config |
| 21 | Dependency, code, secret and image scans | `.github/workflows/ci.yml`, `codeql.yml`, `security.yml` | CI | Config |

## How to re-check on your machine

```bash
cd backend && .venv/bin/python -m pytest -q
cd ../frontend && npm run lint && npm test && npm run build
grep -rn "dangerouslySetInnerHTML\|localStorage" frontend/src || echo "none found"
```

This table is a checklist for the demo, not a claim that the system is secure.