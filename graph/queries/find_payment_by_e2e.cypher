// Resolve a payment from its end-to-end id.
MATCH (p:Payment {endToEndId: $id})
RETURN p.uetr AS uetr
LIMIT 1
