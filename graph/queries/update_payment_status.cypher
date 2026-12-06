// Release or reject a held payment and record who did it in the audit trail.
// The audit event joins the audit hash chain (seq, prevHash, hash), see app/audit/chain.py.
MATCH (p:Payment {uetr: $uetr})
SET p.status = $status
MERGE (a:AuditEvent {id: $auditId})
ON CREATE SET a.action = $status, a.uetr = $uetr, a.actor = $actor, a.ts = $now,
  a.seq = $seq, a.prevHash = $prevHash, a.hash = $hash
MERGE (p)-[:AUDITED_BY]->(a)
RETURN p.uetr AS uetr