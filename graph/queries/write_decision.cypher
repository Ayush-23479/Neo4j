// Store one Decision, link it to its Payment and set the Payment status.
// HOLD is a recommendation: only the review endpoint (Task 15) moves a HELD payment on.
MATCH (p:Payment {uetr: $uetr})
MERGE (d:Decision {id: $id})
ON CREATE SET d.seq = $seq, d.paymentUetr = $uetr, d.outcome = $outcome, d.score = $score,
  d.pathJson = $pathJson, d.reasonCodes = $reasonCodes, d.prevHash = $prevHash,
  d.hash = $hash, d.ts = $ts
MERGE (p)-[:SCREENED_AS]->(d)
SET p.status = $status
RETURN d.id AS id