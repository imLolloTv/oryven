# Anonymous Telemetry Specification

Oryven includes an **opt-out anonymous usage telemetry** model designed to help maintainers understand version adoption and supported deployment environments without compromising user privacy.

Telemetry is **enabled by default**. The API sends a heartbeat at startup and every 24 hours to `https://oryven.dpdns.org/v1/heartbeat`, falling back to `https://collector-oryven.nloreee.it/v1/heartbeat`. `TELEMETRY_ENDPOINT` replaces both. Delivery is asynchronous and fail-silent.

---

## How to Disable (Opt-Out)

Set the following environment variable in `.env` or `docker-compose.yml`:

```env
TELEMETRY_ENABLED=false
```

Administrators can also turn it off from **Admin → System → Anonymous telemetry**. To prevent the first heartbeat, set the environment variable before the first start. An empty `TELEMETRY_ENDPOINT` means the default collectors are used, not that telemetry is off.

---

## Strict Data Boundaries

### What the payload includes

- Random, non-reversible instance UUID (generated locally, never tied to domain, IP, or hardware)
- Oryven version and milestone identifier (e.g. `1.0.0-rc.1`)
- A list of media categories (currently fixed: `["movie", "tv_show", "anime"]`)
- Schema version and timestamp

### What is NEVER collected

- Usernames, emails, OIDC issuers/subjects, or session identifiers
- IP addresses in the payload (the receiving server necessarily sees the source IP; the collector application does not store it), hostnames, reverse proxy domains, or URLs
- Personal libraries, tracked titles, ratings, reviews, notes, watch history, or collections
- API keys, tokens, credentials, or plugin secrets

### Example Payload Preview

```json
{
  "schemaVersion": 1,
  "instanceId": "550e8400-e29b-41d4-a716-446655440000",
  "appVersion": "1.0.0-rc.1",
  "activeMediaTypes": ["movie", "tv_show", "anime"],
  "timestamp": "2026-12-06T00:00:00Z"
}
```
