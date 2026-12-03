// The review queue: payments that screening held and nobody has released or rejected yet.
MATCH (p:Payment {status: 'HELD'})
RETURN p.uetr AS uetr, p.amount AS amount, p.currency AS currency, p.payerId AS payerId,
  p.createdAt AS createdAt
ORDER BY createdAt, uetr
