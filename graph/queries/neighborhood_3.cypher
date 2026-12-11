// Graph explorer: everything within 3 hop(s) of one party, over the five hop relationships only.
// The party id is a parameter. Relate does not allow a parameter in the depth, so there is one
// prepared query per depth (1, 2, 3). Nearest paths first, at most 400 rows. Python builds the
// masked nodes and edges and caps them at 60 nodes.
MATCH p = (s:Party {id: $partyId})
      -[:OWNS|DIRECTOR_OF|REGISTERED_AT|SHARES_PHONE|SENT_FUNDS_TO*1..3]-(x)
WITH p, length(p) AS hops
ORDER BY hops
LIMIT 400
RETURN hops,
       [n IN nodes(p) | labels(n)] AS nodeLabels,
       [n IN nodes(p) | coalesce(n.id, n.normalizedAddress, n.number)] AS keys,
       [n IN nodes(p) | n.name] AS names,
       [r IN relationships(p) | type(r)] AS linkTypes
