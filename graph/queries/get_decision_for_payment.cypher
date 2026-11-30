// The Decision already written for one payment, if any (screening is idempotent by uetr).
MATCH (:Payment {uetr: $uetr})-[:SCREENED_AS]->(d:Decision)
RETURN d.id AS id, d.seq AS seq, d.paymentUetr AS paymentUetr, d.outcome AS outcome,
  d.score AS score, d.pathJson AS pathJson, d.reasonCodes AS reasonCodes,
  d.prevHash AS prevHash, d.hash AS hash, d.ts AS ts
LIMIT 1