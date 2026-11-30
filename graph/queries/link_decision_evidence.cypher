// Link a Decision to the parties and watchlist entries along its path.
MATCH (d:Decision {id: $id})
UNWIND $nodeIds AS nid
OPTIONAL MATCH (a:Party {id: nid})
OPTIONAL MATCH (s:SanctionedEntity {id: nid})
WITH d, coalesce(a, s) AS n WHERE n IS NOT NULL
MERGE (d)-[:EVIDENCE]->(n)
RETURN count(n) AS linked