# Submission checklist

Hackathon: Relate by Neo4j. Deadline: **11 Dec 2026, 3:00 pm GMT-11** (12 Dec, 07:30 IST). Aim to submit at least 3 hours early.

## 1. Code is green

- [ ] `cd frontend && npm install react-router-dom@^7.18.3` done, lockfile committed (fixes the Trivy ReDoS finding)
- [ ] CI and Security scans pass on the branch
- [ ] `feature/glassrail-ui` merged to `main` (open a PR, check files, merge)
- [ ] `make test` and `make lint` pass locally
- [ ] `git checkout data/graph.rl` run after any manual testing, no stray changes in `git status`
- [ ] No real secrets: `.env` is not committed, `.env.example` has placeholders only

## 2. It runs from a clean clone

- [ ] `git clone` into a new folder
- [ ] `cp .env.example .env && make demo` works and prints three payment ids
- [ ] http://localhost:3000 loads, http://localhost:3000/api/health is OK
- [ ] `bash scripts/fresh_clone_check.sh` passes (commit first)
- [ ] Sign in as `analyst` / `analyst-demo`: queue, payment tabs, release works
- [ ] Sign in as `admin` / `admin-demo`: Sandbox ingest page works
- [ ] Sign up as a new viewer: read-only banner shows, no release button
- [ ] Integrity page verifies both chains
- [ ] `make tamper` fails the check and names the record

## 3. Repository

- [ ] README: video link added, "Results" numbers match the latest `make report` (test count is now higher than 237)
- [ ] README API table lists `/auth/register`, `/stats`, `/payments`, `/payments/{uetr}/detect` and the viewer role
- [ ] `docs/architecture.md`, `docs/demo-script.md`, `docs/submission-checklist.md` committed
- [ ] `docs/devpost.md` TODO filled with measured times from `docs/test-report.md` (run `make report`)
- [ ] `docs/threat-model.md`, `docs/security-coverage.md`, `graph/README.md` mention viewer role and AppUser
- [ ] LICENSE present (Apache 2.0)
- [ ] Repo is public, description and topics set, banner shows
- [ ] Teammate Lidiya credited (README and Devpost team list)
- [ ] The synthetic data and sandbox-only notice is visible in README, UI and video

## 4. Demo video

- [ ] Recorded with [`demo-script.md`](./demo-script.md), 3 minutes or less
- [ ] Shows: false alarm cleared, hidden-address hold with path and reason, analyst release, lineage timeline with a detector, integrity check, tamper test
- [ ] Clear audio, no private tabs or secrets on screen
- [ ] Uploaded (public or unlisted), link opens while logged out
- [ ] Link added to README and Devpost

## 5. Devpost

- [ ] Project name and tagline: GlassRail, explainable payment holds
- [ ] Description pasted from `docs/devpost.md` (Inspiration, What it does, How we built it with Relate, Challenges, What is next)
- [ ] Built with: Relate, FastAPI, Python, React, TypeScript, Vite, Cytoscape, Docker, nginx, PayPal Sandbox
- [ ] GitHub link, video link, 3 to 5 screenshots (landing, held payment path, review queue, timeline, integrity)
- [ ] Team members added and confirmed
- [ ] Notice kept: all data synthetic, PayPal sandbox only, no security guarantee claimed
- [ ] Any required hackathon fields answered (category, Relate usage)
- [ ] **Submit** (not just save a draft), then open the public page and check every link

## 6. Final five minutes

- [ ] Open the Devpost page in a private window: video plays, repo opens, README renders
- [ ] Screenshot of the "Submitted" status
- [ ] Do not push risky changes after submitting. If you must, tag the submitted commit first (`git tag submission-v1`)
