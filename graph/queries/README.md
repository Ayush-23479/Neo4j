# Named queries

Rule: every query the API runs is a file in this folder, run by name through `GraphClient`
(`run_named` for reads, `run_write` for writes) with `$parameters` only.

- File name: lowercase letters, digits and underscore, ending in `.cypher` (`ping.cypher`).
- One statement per file. Lines starting with `//` are comments.
- Never build query text from input. Route code can only pass a name and a dict of parameters.
- Writes use `MERGE` on the unique key, with `ON CREATE SET` / `ON MATCH SET`.

| File | Used by | What it does |
|---|---|---|
| ping.cypher | /health | Proves the graph answers |
| merge_payment.cypher | ingest | Create or fill a Payment (fills a stub, counts repeats) |
| merge_ledger_entry.cypher | ingest | Create a LedgerEntry, stub Payment, link by UETR |
| merge_paypal_event.cypher | ingest | Create a PayPalEvent |
| merge_bank_message.cypher | ingest | Create a BankMessage, stub Payment, link by UETR |
| link_payment_parties.cypher | ingest | Payer -SENT_FUNDS_TO-> payee, when both Parties exist |
| get_idempotency.cypher / merge_idempotency.cypher | ingest | Remember the first result per key |
| get_payment.cypher, get_payment_links.cypher, count_payments_by_uetr.cypher | ingest, tests | Read back a payment and what points at it |
| get_party_profile.cypher, rollup_sent_funds.cypher, get_rollup_pair.cypher | screening | Read a party, roll payments up into SENT_FUNDS_TO links, read one roll-up |
| link_by_uetr.cypher, link_by_e2e.cypher, link_by_amount_time.cypher, link_by_custom_id.cypher | detect | Match incoming records to a payment |
| list_orphans.cypher, count_orphans.cypher, get_record.cypher | detect | Read the records that matched nothing |
| list_sanctioned.cypher | screening | Read every watchlist entry to compare a payer against |
| store_candidate.cypher | screening | Save a name hit as a SAME_AS_CANDIDATE link with its score and verdict |
| three_hop_to_sanctioned.cypher | screening | The core query: paths of up to three hops to a sanctioned entity |
| mule_ring.cypher | screening | Count the different senders paying one receiver since $since |