// MERGE one Finding by its deterministic id (kind + uetr) and link the proof.
// Same problem, same id: running the detectors twice leaves exactly one Finding.
MATCH (p:Payment {uetr: $uetr})
MERGE (f:Finding {id: $id})
ON CREATE SET f.kind = $kind, f.uetr = $uetr, f.detail = $detail, f.createdAt = $now
MERGE (p)-[:FLAGGED_BY]->(f)
WITH f
UNWIND $evidenceIds AS eid
OPTIONAL MATCH (b:BankMessage {msgId: eid})
OPTIONAL MATCH (l:LedgerEntry {entryId: eid})
OPTIONAL MATCH (e:PayPalEvent {eventId: eid})
WITH f, coalesce(b, l, e) AS r WHERE r IS NOT NULL
MERGE (f)-[:EVIDENCE]->(r)
RETURN count(r) AS linked