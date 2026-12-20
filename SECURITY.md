# Security Policy

## Reporting a Vulnerability

If you discover a security vulnerability in Oryven (such as authentication bypass, IDOR, multi-user data leakage, secret exposure, or plugin isolation bypass), **do not open a public GitHub issue**.

Please report it privately via **GitHub Security Advisories** (Private Vulnerability Reporting) on [`imLolloTv/oryven`](https://github.com/imLolloTv/oryven/security/advisories/new).

Please include:

- Affected component or endpoint
- Steps to reproduce
- Impact assessment

## Security Design Baselines (`v1.0.0`)

- **Authentication:** Local username/email + password authentication alongside optional OIDC Authorization Code + PKCE (`S256`) with strict `(issuer, subject)` identity binding; non-HTTPS `OIDC_ISSUER_URL` values are rejected with an explicit configuration error. Email alone is never treated as the authentication principal.
- **Multi-User Isolation (PostgreSQL RLS):** `oryven_api` and `oryven_worker` connect using the non-superuser `oryven_app` role. PostgreSQL Row-Level Security (`ENABLE` + `FORCE ROW LEVEL SECURITY`) is enforced across all 15 personal user tables, backed by explicit server-side authorization checks for collaborative collections and community privacy/block rules.
- **Tokens & Secrets:** Sessions, Personal API Keys (`ory_pat_…`), and plugin scoped tokens (`oryven_plg_…`) are stored as SHA-256 hashes. Provider API keys (`TMDB_API_KEY`), SMTP/relay credentials, and plugin secrets live server-side only and are recursively redacted from structured and audit logs.
- **Audit Logging:** Global middleware records all API mutations and denied accesses (`401`/`403`/authenticated `404`) across 14 categories with configurable retention (`AUDIT_LOG_RETENTION_DAYS`, default 90 days).
- **Plugins (SDK `0.2.0`):** Zero bundled plugins, explicit admin permission approval with warnings on 9 sensitive permissions, no direct database access, mediated host APIs (`tmdb.read`, isolated KV storage, `allowedDomains` + SSRF-protected `network.fetch`), and same-origin iframe / declarative UI extensions treated as admin-approved trusted code.
