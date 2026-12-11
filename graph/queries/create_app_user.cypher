// Create a viewer account. The unique constraint on AppUser.username refuses a duplicate.
CREATE (u:AppUser {username: $username, passwordHash: $passwordHash, role: 'viewer', createdAt: $now})
RETURN u.username AS username