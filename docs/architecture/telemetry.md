# Anonymous Telemetry Specification

Oryven includes an **opt-out anonymous usage telemetry** model designed to help maintainers understand version adoption and supported deployment environments without compromising user privacy.

> **Milestone 1 status:** `TELEMETRY_ENABLED` defaults to `true` (opt-out) and `TELEMETRY_ENDPOINT` remains unset/empty. **Zero telemetry data is collected or transmitted in Milestone 1.**
>
> **Mandatory Privacy Review Gate:** Before implementing or enabling any background telemetry collector transmission in a future milestone, a dedicated privacy & security review MUST verify payload minimization, absence of PII/reverse-proxy metadata, strict opt-out enforcement, and fail-silent non-blocking transport.
>
> **Collector roadmap & fail-silent guarantee:** Once the dedicated Oryven telemetry collector server is built in its dedicated branch/repository and passes the privacy review, its default endpoint URL will be configured in Oryven Core (overridable via `TELEMETRY_ENDPOINT` and completely disableable via `TELEMETRY_ENABLED=false`). Telemetry delivery will always execute **asynchronously, non-blocking, with a short timeout, and strictly fail-silent**: if the collector is unreachable, offline, or returns an error, Oryven ignores the error cleanly without ever degrading startup, API latency, worker jobs, or user experience.

---

## How to Disable (Opt-Out)

Set the following environment variable in `.env` or `docker-compose.yml`:

```env
TELEMETRY_ENABLED=false
```

In Milestone 3+, an Admin toggle will also be exposed in **Settings**. When `TELEMETRY_ENABLED=false` or `TELEMETRY_ENDPOINT` is empty, **zero** telemetry requests are emitted.

---

## Strict Data Boundaries

### What anonymous telemetry MAY include
- Random, non-reversible instance UUID (generated locally, never tied to domain, IP, or hardware)
- Oryven version and milestone identifier (e.g. `0.1.0-m0`)
- Active media categories enabled on the instance (e.g. `["movie"]`)
- Coarse deployment metadata (e.g. OS/arch, bucketed user count range rather than exact PII)

### What is NEVER collected
- Usernames, emails, OIDC issuers/subjects, or session identifiers
- IP addresses, hostnames, reverse proxy domains, or URLs
- Personal libraries, tracked titles, ratings, reviews, notes, watch history, or collections
- API keys, tokens, credentials, or plugin secrets

### Example Payload Preview

```json
{
  "schemaVersion": 1,
  "instanceId": "550e8400-e29b-41d4-a716-446655440000",
  "appVersion": "0.1.0-m0",
  "activeMediaTypes": ["movie"],
  "timestamp": "2026-12-06T00:00:00Z"
}
```
