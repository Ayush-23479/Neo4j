
## Accepted trade-offs added with sign-up

- **CSP allows inline styles** (`style-src 'self' 'unsafe-inline'`): the Material UI / emotion theme injects styles at runtime. Scripts stay strict (`script-src 'self'`). Accepted because injected styles cannot run code and the app renders no user HTML.
- **Self-service registration** creates read-only `viewer` accounts only (bcrypt, 200-account cap, rate limited in the API and in nginx). Viewers cannot release or reject; that route stays analyst-only and is covered by `test_register.py`.
- Registered accounts are stored as `AppUser` nodes in the demo graph. Synthetic data only; do not reuse real passwords.
- UI look is inspired by Material Dashboard React (MIT, Creative Tim); no template code or external fonts are shipped.