# Devpost text

> All data is synthetic. PayPal is sandbox only.

## Inspiration

A held payment with only a risk score is hard to accept, for the customer and for the analyst.
We wanted every hold to come with proof you can read, and the same graph to answer "where is my
payment?".

## What it does

- Checks the payee name against a synthetic watchlist and also walks up to three hops through
  ownership, director, address and phone links.
- Holds a payment only when it has a path to show, and writes the reason in plain English. A
  similar name with different facts is cleared.
- Lets an analyst release or reject a hold; each review goes into a hash-chained audit trail.
- Matches PayPal sandbox events, simulated bank messages and ledger entries to one payment and
  flags STUCK, MISSING_LEG, DUPLICATE and AMOUNT_MISMATCH on a timeline.
- Ten planted cases (seed 42) check the result end to end.

## How we built it with Relate

Relate runs embedded in the FastAPI process, in one file, `data/graph.rl`. The three-hop walk is
one variable-length path query over mixed link types; records are merged on unique keys, so a
repeated payment is one node; decisions and audit events are nodes in two hash chains. Queries
are named files run with parameters only. Frontend: React, Vite, TypeScript, Cytoscape. Run with
Docker Compose.

## Challenges

- One process per Relate file, so one API worker and one thread owning the connection.
- Records arriving out of order, solved by linking them to the payment afterwards.
- Proving tamper evidence: our own tests found the audit trail had no chain, and we added it.
- Windows line endings in a config file broke a demo password; fixed and tested.

## What is next

- Run the checks on more varied synthetic data.
- Verify the read-only MCP server for agents (not part of the demo).
- TODO: add measured times from `docs/test-report.md` after running `make report`.

## Notice

All people, companies and watchlist entries are fake. PayPal is used in the sandbox only. We make
no claim that the system is secure; see `docs/threat-model.md` for what is and is not covered.