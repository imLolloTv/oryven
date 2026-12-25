# Privacy Policy (Self-Hosted Software)

_Last updated: 2026-12-25_

Oryven is self-hosted open-source software. Each instance operator is the independent **data controller** for the users of their installation. Oryven maintainers do not host, operate, or have access to self-hosted instances. Oryven core does not send usage telemetry to maintainers.

---

## 1. Local Instance Data & Multi-User Isolation

When Oryven is deployed on self-hosted infrastructure:

- All user accounts, authentication records, personal libraries, watch/rewatch histories, episode progress, ratings, private notes, goals, collections, notifications, and community posts are stored **exclusively in the instance operator's own PostgreSQL database and volumes**.
- Personal data tables are isolated per user using **PostgreSQL Row Level Security (RLS)** enforced on a dedicated non-superuser runtime role. Instance administrators (`ADMIN` / `OWNER`) do not have application-level access to other users' private libraries, watch histories, ratings, or notes. They can manage accounts and view audit logs, and whoever controls the server or database can technically access all stored data.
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

### 2.4 Audit & System Logs

Oryven keeps security and system logs in the instance database. Entries for events such as sign-in, registration, sign-out, session revocation, and administration can include the username, IP address, request identifier, action, and timestamp. Administrators can view them. Logs are pruned automatically using `AUDIT_LOG_RETENTION_DAYS` (default 90 days; supported range 7–3650 days). The operator must choose a period appropriate to the deployment. Backup retention is configured and managed separately by the operator.

### 2.5 Browser Storage

Oryven uses a session cookie for authentication, browser storage for interface preferences and app updates, and a service worker cache for static app assets. The web app does not load advertising or analytics trackers, so it has no non-essential web tracking cookies requiring a consent banner. Email templates use system fonts and do not request remote font resources.

---

## 3. External Metadata Providers, Notifications & Plugins

Depending on how the instance operator configures Oryven:

- **Metadata Providers (TMDB / AniList):** Search queries and metadata synchronization requests (titles, seasons, episodes, artwork) are sent from the Oryven server directly to the configured provider APIs (e.g., TMDB, AniList) under those providers' respective privacy policies. Personal user watch histories and ratings are **never** sent to metadata providers.
- **Requests made by your browser:** The web app serves DM Sans fonts from the instance, while artwork can be loaded directly from metadata providers' image servers.
- **Email & Push Notifications (Optional):** If the operator configures SMTP, an HTTP email relay, or Web Push (VAPID), notification payloads and recipient email addresses or push endpoints are transmitted solely to deliver opted-in alerts and account emails. Web Push messages pass through the push service of your browser vendor.
- **Notification Channels (Optional):** Depending on what is configured, notification content is sent to Discord, Telegram, Gotify, ntfy (by default `ntfy.sh`), Apprise, a custom webhook, or an email relay. Channel settings, including webhook URLs and tokens, are stored in the instance database.
- **GitHub (Plugin Installation & Updates):** The server contacts GitHub to install plugins and check for updates. If an administrator connects a GitHub account (OAuth or Personal Access Token), the access token, account name, and avatar URL are stored in the instance database.
- **Plugins & Scoped Tokens:** Third-party plugins require explicit administrator permission approval before activation. Custom route and event handlers currently run in-process under the instance administrator's trust boundary, while out-of-process integrations use revocable scoped tokens (`/api/v1/plugins/self/*`). Any external network access performed by a third-party plugin is governed by that plugin's own code and privacy policy.

---

## 4. Local Community & Visibility Controls

- Community features (profiles, reviews, comments, reactions, polls, follows, friends) exist **strictly inside each installation** and emit `X-Robots-Tag: noindex, nofollow, noarchive` to discourage search-engine indexing.
- Users control visibility per section (`Community`, `Followers`, `Friends`, or `Private`) from **Settings → Privacy**, and may mute or reciprocally block other accounts.
- Personal watch activity is **never** automatically published to the community feed unless explicitly enabled by the user and permitted by their activity visibility setting.

---

## 5. Maintainer Telemetry

Oryven core does not send usage telemetry or heartbeats to its maintainers. The application still makes requests required by features the instance operator configures, such as metadata providers, email, notifications, GitHub plugin updates, and third-party plugins; see section 3.

Oryven core has no AI training feature and does not send user data to AI providers for model training. Third-party plugins or external services may add their own AI processing; operators must review those separately and obtain any required specific consent before enabling them.

---

## 6. Data Ownership, Portability, Retention & Deletion

- **Portability:** Users can export their personal library (including ratings and notes), watch history (including unknown-date entries), collections, goals, TV ignores, and playback progress as a JSON backup (`v1.0` schema) from **Settings**, and restore compatible backups. The export does not include reviews, comments, or other community content, nor account, session, or log data; request these from your instance operator.
- **Session & Key Revocation:** Users can revoke individual sessions, all sessions, or Personal API Keys immediately from **Settings**.
- **Account & Data Deletion:** Users can permanently delete their own account from **Settings → Account**. Deletion removes account-owned records, sessions, and API keys. The instance `OWNER` and last active `ADMIN` must transfer their role first. Audit log entries, including username and IP address, remain until the configured audit retention period; existing database backups follow the operator's backup retention. Contact the operator for access, correction, or deletion requests about data not included in the self-service export.

## 7. Legal Contact & Instance-Specific Information

This document describes the Oryven software defaults. The instance operator must publish their identity and privacy contact (configurable via `LEGAL_CONTROLLER_NAME` and `LEGAL_CONTACT_EMAIL` to populate `/legal`), applicable terms, data-processing agreements, sub-processor list, and retention schedule for their deployment. Oryven does not sell subscriptions and does not send marketing messages. There are no refunds, renewals, or marketing unsubscribe flows in the self-hosted application.

## 8. Terms Acceptance Record

During first-time onboarding, users must affirmatively accept the displayed terms before finishing setup. The instance stores the accepted terms version and timestamp on the user account and keeps a per-version acceptance record. Updating the terms version requires updating the shared version constant and informing users as appropriate.

The software does not collect a user's date of birth or implement a universal parental-consent check. Instance operators must define an age policy appropriate to their users and jurisdiction and obtain verifiable parental or guardian consent where required before admitting minors.
