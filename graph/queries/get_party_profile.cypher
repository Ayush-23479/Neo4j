// One party with what screening needs. Returns the CITY of the address, never the street
// (normalizedAddress is deliberately not returned). Phones are masked in Python.
MATCH (p:Party {id: $partyId})
OPTIONAL MATCH (p)-[:REGISTERED_AT|LIVES_AT]->(a:Address)
OPTIONAL MATCH (p)-[:SHARES_PHONE]->(ph:Phone)
WITH p, collect(DISTINCT a.city) AS cities, collect(DISTINCT ph.number) AS phones
RETURN p.id AS id, p.name AS name, p.kind AS kind, p.dobYear AS dobYear, p.country AS country,
  p.trustScore AS trustScore, cities, phones