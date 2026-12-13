# Terms of Service (Template for Self-Hosted Oryven Instances)

_Last updated: 2026-12-06_

> **Notice:** This document provides standard Terms of Service for using the Oryven software and a baseline template for self-hosted instance operators. It does not constitute legal advice. Instance operators opening Oryven to external users should review and adapt these terms to their local jurisdiction.

---

## 1. Software Nature & License

- Oryven is open-source, self-hosted software distributed under a **dual-license** model:
  - Oryven Core, web app, backend, worker, and internal packages are licensed under **`AGPL-3.0-only`** (see root `LICENSE`).
  - `@oryven/plugin-sdk` is licensed under **`Apache-2.0`** (see `packages/plugin-sdk/LICENSE`).
  - Third-party out-of-process plugins may choose their own licenses independently.
- The software is provided **"AS IS"**, without warranty of any kind, express or implied, including fitness for a particular purpose or uninterrupted availability.

## 2. Self-Hosted Operator Responsibility

- Each Oryven deployment is operated independently by its host/administrator.
- The instance operator is solely responsible for infrastructure security, TLS termination, backups, OIDC identity provider configuration, external API key compliance (e.g. TMDB attribution and rate limits), and user access policies (`PUBLIC_REGISTRATION_ENABLED`).

## 3. Acceptable Use (Multi-User Instances)

Users granted access to an Oryven instance agree not to:

- Attempt to bypass multi-user isolation, session security, or rate limits;
- Abuse external provider integrations or upload malicious plugins/configurations;
- Use the instance in violation of applicable laws.

## 4. User Content & Data Portability

- You retain full ownership of your personal notes, reviews, ratings, collections, and watch history stored on the instance.
- Instance operators may suspend or remove accounts in accordance with their community or server rules, and are encouraged to allow data export prior to account removal.

## 5. Third-Party Services & Plugins

- Oryven integrates with optional third-party metadata providers and independent plugins. Their availability, accuracy, and terms of use are governed by their respective providers and authors.
