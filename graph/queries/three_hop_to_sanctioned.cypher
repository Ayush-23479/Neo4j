// The core query. From the payer ($partyId), follow up to three hops of the
// five hop relationships to any sanctioned entity.
//
// The payer id is always a parameter, never pasted into the query. The depth
// is capped at three and the rows at five. No rows means zero hops, which is
// the AUTO-CLEAR case.
MATCH p = (payer:Party {id: $partyId})
      -[:OWNS|DIRECTOR_OF|REGISTERED_AT|SHARES_PHONE|SENT_FUNDS_TO*1..3]-(target:SanctionedEntity)
WITH p, target, length(p) AS hops
ORDER BY hops
LIMIT 5
RETURN hops,
       [n IN nodes(p) | coalesce(n.name, n.normalizedAddress, n.number, n.id)] AS labels,
       [n IN nodes(p) | labels(n)] AS nodeLabels,
       [n IN nodes(p) | n.id] AS partyIds,
       [r IN relationships(p) | type(r)] AS linkTypes,
       target.id AS sanctionedId,
       target.name AS sanctionedName
