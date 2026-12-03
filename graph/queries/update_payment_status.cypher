// Release or reject a held payment and record who did it in the audit trail.
MATCH (p:Payment {uetr: $uetr})
SET p.status = $status
MERGE (a:AuditEvent {id: $auditId})
ON CREATE SET a.action = $status, a.uetr = $uetr, a.actor = $actor, a.ts = $now
MERGE (p)-[:AUDITED_BY]->(a)
RETURN p.uetr AS uetr
