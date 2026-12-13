# Security Policy

## Reporting a Vulnerability

If you discover a security vulnerability in Oryven (such as authentication bypass, IDOR, multi-user data leakage, secret exposure, or plugin sandbox escape), **do not open a public GitHub issue**.

Please report it privately to the repository maintainers via GitHub Security Advisories (Private Vulnerability Reporting) once the repository is hosted on GitHub.

Include:

- Affected component or endpoint
- Steps to reproduce
- Impact assessment

## Security Design Baselines

- **Authentication:** OIDC `(issuer, subject)` binding; email alone is never treated as the authentication principal.
- **Isolation:** Server-side ownership checks derived exclusively from authenticated session context, backed by PostgreSQL foreign keys and planned Row Level Security.
- **Secrets:** Provider API keys and plugin secrets live server-side only and are redacted from structured logs.
- **Plugins:** Out-of-process execution with explicit permission approval and no direct database access.
