// The audit trail of one payment, oldest first.
MATCH (:Payment {uetr: $uetr})-[:AUDITED_BY]->(a:AuditEvent)
RETURN a.id AS id, a.action AS action, a.actor AS actor, a.ts AS ts
ORDER BY ts, id
