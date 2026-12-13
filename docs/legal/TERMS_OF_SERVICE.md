# Terms of Service (Self-Hosted Software & Operator Template)

_Last updated: 2026-12-13_

> **Important Legal Notice (Draft / Operator Template):** This document provides baseline Terms of Service for the open-source Oryven software and a starting template for self-hosted instance operators. It does **not** constitute legal advice and is **not** certified as compliant with any specific national or regional law. Before using these terms for a public or multi-user production instance, operators **must have them reviewed and tailored by a qualified legal professional**.

---

## 1. Software Nature & Open-Source Licensing

- Oryven is independent, open-source, self-hosted media cataloging and tracking software distributed under a **dual-license** model:
  - Oryven Core, web application, API backend, background worker, and internal packages are licensed under **`AGPL-3.0-only`** (see root `LICENSE`).
  - `@oryven/plugin-sdk` is licensed under **`Apache-2.0`** (see `packages/plugin-sdk/LICENSE`).
  - Independent third-party plugins may be distributed under their own licenses.
- **No Warranty:** To the maximum extent permitted by applicable law, the software is provided **"AS IS"** and **"AS AVAILABLE"**, without warranty of any kind, express or implied, including merchantability, fitness for a particular purpose, non-infringement, or uninterrupted availability.

---

## 2. Self-Hosted Operator Responsibilities

Each Oryven installation is deployed and governed independently by its operator/administrator. The instance operator is solely responsible for:

- Infrastructure security, HTTPS/TLS termination, database backups, and software updates;
- Choosing and managing authentication methods (local password authentication and/or OIDC identity providers) and registration policies (`open`, `invite_only`, `approval_required`, `disabled`);
- Configuring optional external integrations (TMDB API keys and attribution, AniList, SMTP/HTTP email relays, Web Push, and third-party plugins) in compliance with those providers' terms and rate limits;
- Publishing an instance-specific Privacy Policy and Terms of Service, complying with applicable data-protection laws, and moderating local community content where community features are used;
- Configuring telemetry preferences (`TELEMETRY_ENABLED=false` to opt out).

---

## 3. User Accounts & Security

- Users are responsible for safeguarding their local password, OIDC account, active sessions, and any Personal API Keys (`ory_pat_*`) they create.
- Users must promptly revoke compromised sessions or Personal API Keys from **Settings** and notify the instance operator if unauthorized access is suspected.

---

## 4. Acceptable Use (Multi-User & Community Instances)

Users granted access to an Oryven instance agree not to:

- Attempt to bypass authentication, multi-user data isolation (RLS), CSRF protections, permission scopes, or API rate limits;
- Abuse external metadata integrations, automated importers, or upload malicious plugins or crafted files;
- Post unlawful, abusive, harassing, or infringing content in community reviews, comments, polls, or public profiles;
- Use the instance in violation of applicable laws or the instance operator's local rules.

---

## 5. User Content, Ownership & Data Portability

- You retain full ownership of the personal data you record in Oryven (libraries, watch/rewatch history, ratings, notes, collections, goals, and reviews).
- You may export your personal data at any time in portable JSON format via **Settings**.
- On shared instances, operators and moderators may moderate community-published content, suspend accounts, or remove accounts in accordance with instance policies and moderation/appeal procedures. Operators are encouraged to provide reasonable notice and allow personal data export prior to non-emergency account removal.

---

## 6. Third-Party Services & Plugins

- Oryven optionally connects to third-party metadata providers (such as TMDB and AniList), notification relays, and independent out-of-process plugins.
- Availability, accuracy, licensing, and terms of use for third-party APIs and plugins are governed exclusively by their respective providers and authors. Oryven maintainers are not responsible for third-party services or community-authored plugins.

---

## 7. Limitation of Liability

To the maximum extent permitted by law, neither the Oryven authors/contributors nor an instance operator (unless otherwise mandated by applicable law) shall be liable for indirect, incidental, special, consequential, or punitive damages, or for loss of data resulting from use or inability to use the software, misconfiguration, or failure to maintain backups.
