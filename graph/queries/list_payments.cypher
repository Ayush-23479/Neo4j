// Newest payments first, any status. The caller passes a row limit and a skip count.
MATCH (p:Payment)
RETURN p.uetr AS uetr, p.amount AS amount, p.currency AS currency, p.status AS status,
  p.createdAt AS createdAt
ORDER BY createdAt DESC, uetr
SKIP $offset LIMIT $limit
