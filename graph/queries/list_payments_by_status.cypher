// Same as list_payments, for one status (HELD, AUTO_CLEARED, RELEASED, REJECTED, PENDING).
MATCH (p:Payment {status: $status})
RETURN p.uetr AS uetr, p.amount AS amount, p.currency AS currency, p.status AS status,
  p.createdAt AS createdAt
ORDER BY createdAt DESC, uetr
SKIP $offset LIMIT $limit
