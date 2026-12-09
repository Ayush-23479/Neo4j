// How many sign-in accounts exist (registration is capped).
MATCH (u:AppUser)
RETURN count(u) AS n