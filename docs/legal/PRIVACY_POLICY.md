# Privacy Policy (Self-Hosted Software & Optional Telemetry)

_Last updated: 2026-12-16_

Oryven is self-hosted open-source software. Each instance operator is the independent **data controller** for the users of their installation. Oryven maintainers do not host, operate, or have access to self-hosted instances. The only data the software sends to the maintainers by default is the telemetry described in section 5.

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

Oryven keeps security and system logs in the instance database. Entries for events such as sign-in, registration, sign-out, session revocation, and administration can include the username, IP address, request identifier, action, and timestamp. Administrators can view them. Oryven does **not** delete these entries automatically; the operator is responsible for defining and applying a retention period.

### 2.5 Browser Storage

Oryven uses a session cookie for authentication, browser local/session storage for interface preferences (such as language and layout) and app updates, and a service worker cache for static app assets.

---

## 3. External Metadata Providers, Notifications & Plugins

Depending on how the instance operator configures Oryven:

- **Metadata Providers (TMDB / AniList):** Search queries and metadata synchronization requests (titles, seasons, episodes, artwork) are sent from the Oryven server directly to the configured provider APIs (e.g., TMDB, AniList) under those providers' respective privacy policies. Personal user watch histories and ratings are **never** sent to metadata providers.
- **Requests made by your browser:** The web app loads fonts from Google Fonts (`fonts.googleapis.com`, `fonts.gstatic.com`), and artwork can be loaded directly from the metadata providers' image servers. HTML emails also reference Google Fonts. These providers receive your IP address and user-agent when the resources are requested.
- **Email & Push Notifications (Optional):** If the operator configures SMTP, an HTTP email relay, or Web Push (VAPID), notification payloads and recipient email addresses or push endpoints are transmitted solely to deliver opted-in alerts and account emails. Web Push messages pass through the push service of your browser vendor.
- **Notification Channels (Optional):** Depending on what is configured, notification content is sent to Discord, Telegram, Gotify, ntfy (by default `ntfy.sh`), Apprise, a custom webhook, or an email relay. Channel settings, including webhook URLs and tokens, are stored in the instance database.
- **GitHub (Plugin Installation & Updates):** The server contacts GitHub to install plugins and check for updates. If an administrator connects a GitHub account (OAuth or Personal Access Token), the access token, account name, and avatar URL are stored in the instance database.
- **Out-of-Process Plugins:** Third-party plugins run out-of-process with explicit administrator permission approval and revocable scoped tokens. Any external network access performed by a third-party plugin is governed by that plugin's own code and privacy policy.

---

## 4. Local Community & Visibility Controls

- Community features (profiles, reviews, comments, reactions, polls, follows, friends) exist **strictly inside each installation** and emit `X-Robots-Tag: noindex, nofollow, noarchive` to discourage search-engine indexing.
- Users control visibility per section (`Community`, `Followers`, `Friends`, or `Private`) from **Settings → Privacy**, and may mute or reciprocally block other accounts.
- Personal watch activity is **never** automatically published to the community feed unless explicitly enabled by the user and permitted by their activity visibility setting.

---

## 5. Usage Telemetry (Opt-Out)

Oryven sends a pseudonymous usage heartbeat to help maintainers understand version adoption. For this data, the Oryven project maintainer ([`imLolloTv`](https://github.com/imLolloTv/oryven)) is the recipient and data controller.

- **Enabled by default:** A heartbeat is sent when the API starts and every 24 hours while it runs. To prevent the first transmission, set `TELEMETRY_ENABLED=false` in `.env` / Docker Compose before the first start. It can also be turned off later from **Admin → System → Anonymous telemetry**.
- **Destination:** `https://oryven.dpdns.org/v1/heartbeat`, with fallback to `https://collector-oryven.nloreee.it/v1/heartbeat`. `TELEMETRY_ENDPOINT` replaces both.
- **Payload:** A random instance UUID generated and stored locally, the application version, a list of media categories (currently always `movie`, `tv_show`, `anime`), a schema version, and a timestamp.
- **Never included in the payload:** Watch activity, libraries, ratings, reviews, notes, collections, usernames, emails, account lists, credentials, API keys, plugin secrets, hostnames, domains, or URLs.
- **IP address:** As with any HTTPS request, the receiving server and its network infrastructure see the sending server's IP address. The collector application does not read, log, or store it.
- **Stored by the collector:** The instance UUID, latest version and media categories, first and last seen times, a heartbeat count, and daily totals. There is currently no automatic deletion.
- **Deletion requests:** Open an issue on the Oryven repository quoting your instance UUID (stored in the `telemetry-instance-id` file in the data directory).

For technical details, see the [Telemetry Specification](../architecture/telemetry.md).

---

## 6. Data Ownership, Portability, Retention & Deletion

- **Portability:** Users can export their personal library (including ratings and notes), watch history, collections, and goals as a JSON backup (`v1.0` schema) from **Settings**, and restore compatible backups. The export does not include reviews, comments, or other community content, nor account, session, or log data; request these from your instance operator.
- **Session & Key Revocation:** Users can revoke individual sessions, all sessions, or Personal API Keys immediately from **Settings**.
- **Account & Data Deletion:** There is no self-service account deletion. Users should ask their instance operator, who can suspend or permanently delete accounts. The instance `OWNER` account cannot be deleted from the admin panel. Audit log entries, including username and IP address, remain after an account is deleted, and existing database backups follow the operator's backup retention. Contact your instance operator for data-subject requests (access, rectification, erasure).
