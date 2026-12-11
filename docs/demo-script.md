# Demo script (about 3 minutes)

Goal: show that a hold always comes with proof, that false alarms are cleared, that the same graph tracks the payment, and that the log can be checked.

## Before recording

```bash
cp .env.example .env
make demo                 # seeds, starts Docker, prints the payment ids
```

- Open http://localhost:3000 in a clean browser window, zoom 100 percent, dark mode off.
- Sign out. Close other tabs and notifications.
- Have the **Demo scenarios** page ready. It lists the ten planted cases, so you never type an id.
- Accounts: `analyst` / `analyst-demo`, `admin` / `admin-demo`. Sign-up makes a read-only viewer.
- Do not commit after the demo: run `git checkout data/graph.rl`.

## Script

| Time | Do | Say |
|---|---|---|
| 0:00 | Landing page. Toggle Analyst, then Viewer. | "When a payment is held, the customer and the analyst both ask why. A score is not a reason. GlassRail only holds a payment when it can show the path." |
| 0:15 | Click **Sign up**, make a viewer, land on Home. | "Anyone can sign up as a read-only viewer. Tokens live in memory only." |
| 0:30 | Demo scenarios, **FALSE_ALARM**. Open it. | "Common name, matches a watchlist entry. Birth year, country and address differ. Cleared with zero hops. No false alarm." |
| 0:55 | Back, **HIDDEN_ADDRESS**. Open **Why held**. | "Clean name, but the payer owns a company at an address shared with a sanctioned company. Three hops. Here is the path, here is the plain sentence, here is how the score adds up: 50 or more is a hold." |
| 1:30 | Point at the red path, then the list under it, then the score bar. | "Same proof as a graph, as a list for screen readers, and as points. The sentence is a fixed template, not AI." |
| 1:45 | Sign out. Sign in as **analyst**. Open **Review queue**, open HIDDEN_ADDRESS. | "Only an analyst can act." |
| 1:55 | **Release**, confirm, show the toast and status change. | "Confirmed, recorded, and chained into the audit trail." |
| 2:10 | **MULE_RING** from scenarios (optional, 10 s). | "Six senders into one receiver in a day. Signal shown, no false hold." |
| 2:20 | **STUCK** payment, **Timeline** tab, then **Findings**. | "Same graph tracks the money. PayPal, bank and ledger records on one timeline. The instruction went out and nothing came back, so STUCK." Click **Re-run detectors**. |
| 2:40 | **Integrity** page. Click verify on both chains. | "Decisions and reviews are hash-chained. Both verify." |
| 2:50 | Terminal: `make tamper`. | "I edit one decision on a copy. The check fails and names the record." |
| 3:00 | Landing or Help page. | "Synthetic data, PayPal sandbox only. Built on one Relate file. Thank you." |

## If something goes wrong

| Problem | Fix |
|---|---|
| Signed out suddenly | Normal after a reload or 15 minutes. Sign in again. |
| Page shows errors or empty lists | Stop and rerun `make demo`. Check http://localhost:3000/api/health. |
| Docker build times out | Retry. Pip downloads can time out on a bad network. |
| "Too many requests" | Wait a minute. Login and API are rate limited. |
| No backend, only a UI take needed | `cd frontend && npm run dev:mock` and open http://localhost:5173. Shows the yellow mock banner. |

## Recording tips

- 1080p, mic close, one take per section is fine. Trim, do not speed up.
- Keep the cursor slow. Pause one second on the red path.
- Show the "synthetic data, sandbox only" line at the start or end.
- Upload to YouTube as unlisted or public, then put the link in the README and on Devpost.
