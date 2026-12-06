# OIDC Configuration & Protected Bootstrap Architecture

Oryven supports two complementary configuration paths for self-hosted deployments while preserving a single authoritative source of truth and preventing unauthenticated takeover.

> **Milestone 1 implementation status:**
> - **Implemented (Backend API):** Protected bootstrap (`GET /api/v1/bootstrap/status`, `POST /api/v1/bootstrap/start`, atomic `UNINITIALIZED` → `INITIALIZED` transition with one-time setup token) and OIDC configuration via environment variables (`OIDC_*`, auto-negotiating `client_secret_basic` / `client_secret_post` / `none` from discovery metadata).
> - **Not yet implemented (Planned for M3):** Browser `/setup` bootstrap UI and interactive OIDC web setup wizard. Until those UI screens are built, bootstrap is executed via the `/api/v1/bootstrap/*` endpoints and OIDC is configured via environment variables.

---

## 1. Protected First-Admin Bootstrap (`UNINITIALIZED` → `INITIALIZED`)

A fresh Oryven instance starts in `instance_state.status = 'UNINITIALIZED'` (singleton row `id = 1`).
- **No public takeover:** Standard `GET /api/v1/auth/login` is rejected with `403 FORBIDDEN` while `UNINITIALIZED`.
- **One-time setup token:**
  - Either pre-supplied via `ORYVEN_SETUP_TOKEN` (for automated deployments), or
  - Auto-generated (32 cryptographic bytes) and written exclusively to `${ORYVEN_DATA_DIR}/setup-token.txt` with `0600` permissions (never printed to logs).
  - Only the **SHA-256 hash** (`setup_token_hash`) is persisted in `instance_state`.
- **Atomic single-winner transition:** `POST /api/v1/bootstrap/start` verifies the setup token in constant time and starts a `bootstrap_admin` OIDC PKCE flow. On OIDC callback, PostgreSQL executes an atomic `UPDATE instance_state SET status = 'INITIALIZED', setup_token_hash = NULL WHERE id = 1 AND status = 'UNINITIALIZED' AND setup_token_hash = ...`. Concurrent races or repeat attempts fail with `409 CONFLICT`, and the setup token file is deleted.

---

## 2. Web Setup Wizard vs. Environment Variable Configuration

| Aspect | Environment Variables (`OIDC_*`) | Web Setup Wizard (UI in M3+) |
| --- | --- | --- |
| **Target audience** | GitOps / Docker Compose / automated deployments | Interactive self-hosters starting from an empty `.env` |
| **Secret storage** | Process environment / Docker secrets | Server-side PostgreSQL encrypted at rest (`integrations` / system settings, AES-256-GCM key derived from server secret) |
| **Precedence** | **Highest priority** | Used only when corresponding `OIDC_*` env vars are unset |

### Precedence & Conflict Behavior

To avoid split-brain configuration:
1. **Env wins unconditionally:** Whenever `OIDC_ISSUER_URL` and `OIDC_CLIENT_ID` are set in environment variables, they override any database-stored OIDC configuration.
2. **UI visibility on conflict:** When the Web Setup Wizard / Admin Settings UI is added in Milestone 3, fields governed by environment variables are rendered as **read-only ("Managed by environment")**, and any stale DB configuration mismatch triggers an explicit warning banner rather than silently mixing `issuer` from env with `client_secret` from DB.
3. **Never split a provider config:** An OIDC provider definition (`issuerUrl`, `clientId`, `clientSecret`, `redirectUri`, `scopes`) is resolved atomically as one complete source (either `env` or `database`), never merged field-by-field across both.

---

## 3. Secret Protection Rules

- `OIDC_CLIENT_SECRET`, `ORYVEN_SETUP_TOKEN`, PKCE `code_verifier`, raw session tokens, and cookies are redacted automatically by `@oryven/config` (`createLogger`).
- Session tokens are stored in `user_sessions` only as SHA-256 hex digests.
- `ORYVEN_SETUP_TOKEN` is stored in `instance_state` only as a SHA-256 hex digest and cleared immediately upon initialization.
- Database runtime containers (`oryven-api`, `oryven-worker`) connect using the non-superuser `oryven_app` role (`NOBYPASSRLS`) and never receive the PostgreSQL owner/migrator password.
