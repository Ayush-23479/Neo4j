// Every Decision in chain order, with all the fields the hash covers.
MATCH (d:Decision)
RETURN d.id AS id, d.seq AS seq, d.paymentUetr AS paymentUetr, d.outcome AS outcome,
  d.score AS score, d.pathJson AS pathJson, d.reasonCodes AS reasonCodes,
  d.prevHash AS prevHash, d.hash AS hash, d.ts AS ts
ORDER BY seq