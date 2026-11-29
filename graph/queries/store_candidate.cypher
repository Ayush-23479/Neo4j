// One candidate link with the score that produced it and the verdict on it.
// A name match is never proof: this link is never followed by the three-hop
// walk. MERGE keeps one link per pair, so a rerun updates it instead of
// adding a second one.
MATCH (payer:Party {id: $partyId})
MATCH (entry:SanctionedEntity {id: $sanctionedId})
MERGE (payer)-[r:SAME_AS_CANDIDATE]->(entry)
ON CREATE SET r.score = $score, r.verdict = $verdict, r.createdAt = $now
ON MATCH SET r.score = $score, r.verdict = $verdict, r.updatedAt = $now
RETURN r.score AS score, r.verdict AS verdict
