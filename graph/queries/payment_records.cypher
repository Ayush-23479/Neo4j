// Every record linked to one payment: PayPal events, bank messages and ledger entries,
// each with how it was matched.
MATCH (p:Payment {uetr: $uetr})
MATCH (r)-[c:CORRELATES_WITH]->(p)
WHERE (r:PayPalEvent OR r:BankMessage OR r:LedgerEntry) AND c.method IS NOT NULL
RETURN CASE WHEN r:PayPalEvent THEN 'PayPalEvent' WHEN r:BankMessage THEN 'BankMessage' ELSE 'LedgerEntry' END AS kind,
  coalesce(r.eventId, r.msgId, r.entryId) AS id, r.type AS type, r.side AS side,
  r.amount AS amount, r.currency AS currency, r.ts AS ts, r.ingestCount AS ingestCount,
  c.method AS method, c.confidence AS confidence, c.lowConfidence AS lowConfidence
ORDER BY ts, id