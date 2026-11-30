// The newest Decision in the tamper-evident chain (highest seq). No rows means an empty chain.
MATCH (d:Decision)
RETURN d.id AS id, d.seq AS seq, d.hash AS hash
ORDER BY d.seq DESC
LIMIT 1