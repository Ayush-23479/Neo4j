// What scoring and the detectors need to know about one payment.
MATCH (p:Payment {uetr: $uetr})
RETURN p.uetr AS uetr, p.payerId AS payerId, p.payeeId AS payeeId, p.amount AS amount,
  p.currency AS currency, p.feeAmount AS feeAmount, p.createdAt AS createdAt, p.status AS status