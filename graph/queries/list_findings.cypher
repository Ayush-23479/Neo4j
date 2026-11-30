// The Findings of one payment.
MATCH (:Payment {uetr: $uetr})-[:FLAGGED_BY]->(f:Finding)
RETURN f.id AS id, f.kind AS kind, f.uetr AS uetr, f.detail AS detail, f.createdAt AS createdAt
ORDER BY id