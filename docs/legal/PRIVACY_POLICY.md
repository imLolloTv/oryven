# Privacy Policy (Self-Hosted Software & Optional Telemetry)

_Last updated: 2026-12-13_

> **Important Legal Notice (Draft / Operator Template):** This document is a baseline Privacy Policy template for the open-source Oryven software and does **not** constitute legal advice or a certification of regulatory compliance (such as GDPR, CCPA/CPRA, or local privacy laws). Before operating a public or multi-user instance—or prior to a formal stable release claiming compliance—this document **must be reviewed and adapted by a qualified legal professional** for your specific jurisdiction and deployment.
>
> Oryven is self-hosted open-source software. Each instance operator acts as the independent **data controller** for the users of their installation. Oryven maintainers do not host, operate, or have access to self-hosted instances.

---

## 1. Local Instance Data & Multi-User Isolation

When Oryven is deployed on self-hosted infrastructure:

- All user accounts, authentication records, personal libraries, watch/rewatch histories, episode progress, ratings, private notes, goals, collections, notifications, and community posts are stored **exclusively in the instance operator's own PostgreSQL database and volumes**.
- Personal data tables are isolated per user using **PostgreSQL Row Level Security (RLS)** enforced on a dedicated non-superuser runtime role. Even instance administrators (`ADMIN` / `OWNER`) do not have application-level access to other users' private libraries, watch histories, ratings, or notes.
- Oryven maintainers have **zero access** to your instance database, user directory, or media activity.

---

## 2. Authentication, Sessions & API Keys

Oryven supports two authentication models, configurable by the instance operator:

### 2.1 Local Username / Email & Password Authentication

- When local authentication is enabled (including initial instance bootstrap), Oryven stores your username, optional display name and email address, and a **cryptographically hashed password** (never plaintext) inside the instance's local PostgreSQL database.
- Passwords are never transmitted to Oryven maintainers or external services.

### 2.2 Optional OIDC (OpenID Connect) Authentication

- When OIDC PKCE authentication is configured by the operator, Oryven stores your identity provider's `issuer` URL, `subject` identifier, and optional profile metadata (`username`, `displayName`, `email`, `avatarUrl`) solely to authenticate sessions and bind your account.
- Your OIDC credentials and password remain with your chosen external identity provider.

### 2.3 Sessions & Personal API Keys

- Active browser sessions store session tokens (HTTP-only cookies), user-agent strings, IP addresses, and timestamps to let users inspect and revoke active devices from **Settings → Security & Sessions**.
- Users may optionally generate scoped **Personal API Keys** (`ory_pat_*`) for scripts, importers, or MCP clients. Keys are stored hashed in the instance database, isolated to the owning user account, and revocable immediately at any time.

---

## 3. External Metadata Providers, Notifications & Plugins

Depending on how the instance operator configures Oryven:

- **Metadata Providers (TMDB / AniList):** Search queries and metadata synchronization requests (titles, seasons, episodes, artwork) are sent from the Oryven server directly to the configured provider APIs (e.g., TMDB, AniList) under those providers' respective privacy policies. Personal user watch histories and ratings are **never** sent to metadata providers.
- **Email & Push Notifications (Optional):** If the operator configures SMTP, an HTTP email relay, or Web Push (VAPID), notification payloads and recipient email addresses or push endpoints are transmitted solely to deliver opted-in alerts and account emails.
- **Out-of-Process Plugins:** Third-party plugins run out-of-process with explicit administrator permission approval and revocable scoped tokens. Any external network access performed by a third-party plugin is governed by that plugin's own code and privacy policy.

---

## 4. Local Community & Visibility Controls

- Community features (profiles, reviews, comments, reactions, polls, follows, friends) exist **strictly inside each installation** and emit `X-Robots-Tag: noindex, nofollow, noarchive` to discourage search-engine indexing.
- Users control visibility per section (`Community`, `Followers`, `Friends`, or `Private`) from **Settings → Privacy**, and may mute or reciprocally block other accounts.
- Personal watch activity is **never** automatically published to the community feed unless explicitly enabled by the user and permitted by their activity visibility setting.

---

## 5. Optional Anonymous Usage Telemetry (Opt-Out)

Oryven includes an **opt-out anonymous usage telemetry** mechanism to help maintainers understand version adoption and supported deployment environments.

- **Default & Opt-Out:** Enabled by default (`TELEMETRY_ENABLED=true`) and controllable at any time via `TELEMETRY_ENABLED=false` in `.env` / Docker Compose or via **Admin → System → Anonymous telemetry**.
- **Transport:** Strictly asynchronous, non-blocking, and **fail-silent** (if unreachable or disabled, Oryven ignores errors without degrading functionality). Default collector endpoint: `https://oryven.dpdns.org/v1/heartbeat` (fallback: `https://collector-oryven.nloreee.it/v1/heartbeat`), overridable via `TELEMETRY_ENDPOINT`.
- **What MAY be collected:**
  - A random, non-reversible instance UUID generated locally (not tied to domain, IP, or hardware);
  - Oryven application version and milestone identifier;
  - Enabled media categories (e.g., `["movie", "tv_show"]`);
  - Coarse, non-identifying deployment metadata.
- **What is NEVER collected or transmitted:**
  - Watched movies, TV shows, anime, or episodes;
  - Personal ratings, reviews, notes, collections, or watch histories;
  - Usernames, emails, account lists, credentials, API keys, or plugin secrets;
  - IP addresses, hostnames, reverse-proxy domains, or URLs.

For full technical details, see the [Anonymous Telemetry Specification](../architecture/telemetry.md).

---

## 6. Data Ownership, Portability, Retention & Deletion

- **Portability:** Users can export their personal library, watch history, collections, and goals at any time as a portable JSON backup (`v1.0` schema) from **Settings**, and restore compatible backups.
- **Session & Key Revocation:** Users can revoke individual sessions, all sessions, or Personal API Keys immediately from **Settings**.
- **Account & Data Deletion:** Instance administrators can suspend or permanently delete user accounts, or erase the instance PostgreSQL database and volumes at any time. Users on shared instances should contact their instance operator for data-subject requests (access, rectification, erasure).
