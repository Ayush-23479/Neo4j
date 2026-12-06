// The newest AuditEvent in the audit hash chain (highest seq). No rows means an empty chain.
MATCH (a:AuditEvent)
RETURN a.id AS id, a.seq AS seq, a.hash AS hash
ORDER BY a.seq DESC
LIMIT 1