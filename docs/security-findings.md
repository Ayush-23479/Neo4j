# Security findings (Task 18)

A list of what was found and what was done. Keep it honest: open items stay open.
All data is synthetic and PayPal is sandbox only.

## Fixed

| Finding | Severity | Fix |
|---|---|---|
| Names: very long inputs could make fuzzy matching slow | Medium | names are cut at `MAX_NAME_LENGTH` (200) |
| Logs could carry emails, phones, card-like numbers or secret values | Medium | `MaskingFilter` on the root and uvicorn loggers, plus `tests/test_pii_in_logs.py` |
| The container Trivy scan flagged fixable Debian and Alpine packages | High (CI) | `apt-get upgrade` and `apk upgrade` in the Dockerfiles |
| Compose had no resource limits | Low | `mem_limit`, `cpus` and `pids_limit` on both services |
| No test proved that every route needs a token | Medium | `tests/test_route_auth_walk.py` |
| Release and reject events had no hash chain and there was no `/audit/verify` route | Medium | `app/audit/chain.py`, `GET /audit/verify`, `tests/tamper/` |
| A stray carriage return in `.env.example` could turn the admin password into a hidden character | Low | `app/auth.py` strips the value; `.env.example` line endings fixed; `tests/test_auth_env.py` |

## Open (accepted for the hackathon)

| Item | Why it stays | Mitigation |
|---|---|---|
| `DEMO_MODE=local` skips the ingest login | The generator and tests need to load data | nginx blocks `/api/ingest/` from outside; never use local mode on a shared host |
| Tokens cannot be revoked before they expire | No session store | 15 minute lifetime |
| Login rate limits live in memory | One worker, no shared store | nginx adds its own limits |
| Relate cannot cancel a running query | Library limit | A timeout frees the caller; one API worker |
| The backend container filesystem is not read-only | Not tested with Docker in the review | Non-root user, no capabilities, `no-new-privileges`; try `read_only: true` with a `/tmp` tmpfs and check `docker compose up` |
| No ESLint on the frontend | `npm run lint` is a TypeScript check only | Small codebase, no `dangerouslySetInnerHTML` (see coverage table) |
| `relate serve` (MCP) is unverified and bypasses masking | See `docs/mcp.md` | Not part of the demo path |

## Scan results to paste before submitting

Fill these in from the last green CI run. Do not write "clean" unless the run says so.

| Scan | Run link | Result |
|---|---|---|
| ruff, pytest, Bandit, pip-audit | | |
| gitleaks | | |
| CodeQL | | |
| Trivy (files, images) | | |
| OWASP ZAP baseline | | |