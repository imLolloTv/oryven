# OIDC Authentication Setup Guide

Oryven delegates user authentication to an external **OpenID Connect (OIDC)** identity provider using **Authorization Code Flow + PKCE (S256)** and `nonce` verification.

Compatible self-hosted and cloud providers include Pocket ID, Authentik, Authelia, Keycloak, Zitadel, and Kanidm.

---

## 1. Register Oryven in Your OIDC Provider

- **Application type:** Web / Confidential (or Public with PKCE)
- **Grant type:** `authorization_code`
- **PKCE:** `S256` (always sent by Oryven)
- **Redirect URI:**

  ```text
  https://your-oryven-domain.example/api/v1/auth/callback
  ```

  _(For local dev: `http://localhost:8080/api/v1/auth/callback` or `http://localhost:5173/api/v1/auth/callback`)_
- **Scopes:** `openid profile email`

---

## 2. Configure Oryven Environment Variables

Set the following in `.env`:

```env
OIDC_ISSUER_URL=https://auth.example.com/application/o/oryven/
OIDC_CLIENT_ID=your-client-id
OIDC_CLIENT_SECRET=your-client-secret
OIDC_REDIRECT_URI=https://oryven.example.com/api/v1/auth/callback
OIDC_SCOPES=openid profile email

# Registration & Sessions
PUBLIC_REGISTRATION_ENABLED=false
SESSION_COOKIE_NAME=oryven_session
SESSION_TTL_SECONDS=604800
```

> **Note:** Leave `OIDC_CLIENT_SECRET` empty if your OIDC client is configured as a public PKCE client without a secret.

---

## 3. Protected First-Admin Bootstrap & Identity Binding

> **Current scope (Milestone 1):** Protected bootstrap is implemented at the backend API level and is currently executed via API requests. The `/setup` web interface and OIDC web setup wizard are **not implemented yet** (planned for Milestone 3), so OIDC settings must be supplied through environment variables.

1. **Installation state (`UNINITIALIZED` → `INITIALIZED`):** A fresh Oryven instance refuses standard `/api/v1/auth/login` calls (`403 FORBIDDEN`) until the owner completes the protected one-time bootstrap flow.
2. **One-time setup token:**
   - Provide `ORYVEN_SETUP_TOKEN` (min 24 chars) in `.env` for automated deployments, **or**
   - Leave `ORYVEN_SETUP_TOKEN` empty: `oryven-api` generates a cryptographic 32-byte token on first startup and writes it with `0600` permissions to `${ORYVEN_DATA_DIR}/setup-token.txt` (in Docker: `/var/lib/oryven/setup-token.txt`). Raw tokens are never written to logs.
3. **Completing bootstrap (via API in Milestone 1):** Send the setup token to `POST /api/v1/bootstrap/start` (`{"setupToken": "..."}`), open the returned OIDC `authorizationUrl` in a browser, and complete OIDC login. The instance transitions atomically to `INITIALIZED`, assigns `ADMIN` to that OIDC `(issuer, subject)`, and deletes the setup token hash & file.
4. **OIDC client auth negotiation:** Oryven automatically selects `client_secret_basic` or `client_secret_post` (or `none` for public clients without secret) based on the provider's `token_endpoint_auth_methods_supported` discovery metadata.
5. **Identity key:** Oryven binds external logins strictly via **`(issuer, subject)`** in `user_identities`. Email addresses are never used as the unique login identifier or to merge distinct OIDC subjects.
6. **Registration gating:** Subsequent new `(issuer, subject)` logins are rejected with `403 FORBIDDEN` while `PUBLIC_REGISTRATION_ENABLED=false`, or provisioned as `USER` when `PUBLIC_REGISTRATION_ENABLED=true`.
7. **Account deactivation:** Deactivating a user (`isActive: false`) via `PATCH /api/v1/admin/users/:userId` immediately blocks their existing sessions on the next request.

See [OIDC & Bootstrap Architecture](../architecture/oidc-and-bootstrap.md) for precedence rules and secret protection details.
