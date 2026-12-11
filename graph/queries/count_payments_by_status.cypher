// How many payments are in each status (for the dashboard cards).
MATCH (p:Payment)
RETURN p.status AS status, count(p) AS n
