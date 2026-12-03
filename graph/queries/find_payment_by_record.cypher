// Resolve a payment from the id of one of its linked records: a PayPal event or its custom id,
// a bank message id or a ledger entry id.
MATCH (r)-[:CORRELATES_WITH]->(p:Payment)
WHERE r.eventId = $id OR r.customId = $id OR r.msgId = $id OR r.entryId = $id
RETURN p.uetr AS uetr
LIMIT 1
