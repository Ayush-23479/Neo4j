# Reading the graph through MCP (Task 15)

Status: **not verified in this repo.** Everything below is the plan, and each step is marked
with what was and was not confirmed. All data is synthetic and PayPal is sandbox only.

## What this is for

An AI agent (for example Claude Desktop) could read the Relate graph directly and answer
questions such as "who shares a phone with this company?". That is a nice extra for the demo.
It is **not** part of the product. The product reads the graph only through the API in
`backend/app/api/routes.py`, and every answer there is masked and needs a login.

## The two ways to read the graph

| Way | Who uses it | Masking | Login | Status |
|---|---|---|---|---|
| FastAPI routes (`/payments/.../lineage`, `/parties/{id}`) | The React app and judges | Yes: birth year, city, `***NN` phones | JWT, roles | Built and tested |
| Relate's own read-only MCP server (`relate serve`) | A local agent on the same machine | **No.** It sees raw synthetic properties | None | **Unverified** |

## Steps to try it (only on a laptop, never on a shared host)

1. Confirm the command exists: run `relate --help` and look for `serve`. If it is not there,
   stop here and keep this page as "unverified". Do not guess flags.
2. Make a copy of the graph file: `cp data/graph.rl /tmp/graph-readonly.rl`.
   Point the MCP server at the **copy**. Reason: the API holds a lock on `data/graph.rl`
   (one process per Relate file), so a second reader on the live file may be blocked, and a
   reader must never be able to change the live store.
3. Start the server on `localhost` only. Do not bind `0.0.0.0` and do not publish a port in
   `docker-compose.yml`.
4. Add it to the agent's MCP settings with the exact command that step 1 confirmed.
5. Ask a read-only question and compare it with the API answer for the same payment.

## Rules

- Read-only. No write tools, no `CREATE`, `MERGE`, `SET` or `DELETE`.
- Synthetic data only. Never point it at a graph that holds real people.
- It bypasses the masking and the login, so use it for the author's own exploration, not for
  the judges' demo path.
- The API in `docs/relate-notes.md` terms stays the single writer.

## Why the decision is not made through MCP

A hold must be explainable and provable. The decision chain (`backend/app/decision/chain.py`)
is written only by the API, one writer under a lock. An agent that reads through MCP can
help a human understand a case, but it cannot release or reject a payment.