# Security policy

Please report vulnerabilities privately by email to gokularun201@gmail.com. Do not open public issues for security problems.

## Design notes
- No third-party runtime dependencies; strict Content-Security-Policy (no inline script/style, no eval).
- All API routes require a Google sign-in from an allow-listed email or a secret access code; wrong attempts are throttled.
- Outbound requests only go to public https hosts on safe ports, with DNS-pinned connections (SSRF protection).
- API keys and phone tokens stay in the browser; synced data is protected by Postgres row-level security.
