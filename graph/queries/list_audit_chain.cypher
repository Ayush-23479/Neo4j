// Every AuditEvent in chain order, with all the fields the hash covers.
MATCH (a:AuditEvent)
RETURN a.id AS id, a.seq AS seq, a.uetr AS uetr, a.action AS action, a.actor AS actor,
  a.ts AS ts, a.prevHash AS prevHash, a.hash AS hash
ORDER BY seq