# Privacy Policy (Self-Hosted Software & Optional Telemetry)

_Last updated: 2026-12-06_

> **Notice:** Oryven is self-hosted open-source software. If you operate a public or multi-user Oryven instance, you (the instance operator) act as the data controller for your users and are responsible for adapting this policy to your deployment and applicable law.

---

## 1. Local Instance Data

When you deploy Oryven on your own infrastructure:

- All user accounts, OIDC identity bindings (`issuer` and `subject`), media libraries, watch histories, ratings, notes, reviews, and collections are stored **exclusively in your own PostgreSQL database and volumes**.
- Oryven maintainers have **zero access** to your instance database, user lists, or personal media activity.

## 2. OIDC Authentication Data

When OIDC authentication is enabled (Milestone 1+):

- Oryven stores your identity provider's `issuer` URL, `subject` identifier, and optional profile metadata (`username`, `displayName`, `email`, `avatarUrl`) solely to authenticate your session and isolate your personal data.
- Credentials and passwords are handled by your external OIDC identity provider, not stored by Oryven.

## 3. External Metadata Providers & Plugins

- When an instance operator configures an external metadata provider (such as TMDB in Milestone 2+) or installs a plugin, search queries or sync requests are sent from the Oryven server directly to those configured third-party endpoints according to the operator's configuration and those providers' own privacy policies.

## 4. Optional Anonymous Usage Telemetry

- Oryven supports **opt-out anonymous telemetry** (`TELEMETRY_ENABLED=true` by default, also controllable via Admin → System). Anonymous heartbeats are sent with strict **fail-silent, non-blocking** behavior to the dedicated Oryven Telemetry Collector (`https://oryven.dpdns.org/v1/heartbeat`, with automatic fallback to `https://collector-oryven.nloreee.it/v1/heartbeat`, overridable via `TELEMETRY_ENDPOINT`).
- Telemetry contains **only** coarse, non-personal technical metrics (anonymous random instance UUID, Oryven version, enabled media categories) as documented in [Anonymous Telemetry Specification](../architecture/telemetry.md). The collector never logs or stores IP addresses, usernames, emails, or media titles.
- Oryven **never** transmits usernames, emails, IP addresses, watch histories, titles, ratings, or credentials.
- **How to opt out:** Set `TELEMETRY_ENABLED=false` in your `.env` or Docker Compose environment at any time.

## 5. Data Ownership, Export & Deletion

- Users own their personal data. Future releases (Milestone 6) include full self-service export tools.
- Instance administrators can delete user accounts or back up/erase the PostgreSQL database at any time.
