// Every watchlist entry with the facts needed to confirm or reject a name hit:
// the id, the name, the birth year and the country.
MATCH (s:SanctionedEntity)
RETURN s.id AS id, s.name AS name, s.dobYear AS dobYear, s.country AS country
ORDER BY id
