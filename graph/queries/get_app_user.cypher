// One sign-in account by username (viewers created through /auth/register).
MATCH (u:AppUser {username: $username})
RETURN u.username AS username, u.passwordHash AS passwordHash, u.role AS role