# Architecture Overview

Oryven is built as a **modular monolith** backed by **PostgreSQL** and deployed via **Docker Compose**.

## System Topology

```mermaid
flowchart LR
  Proxy["External Reverse Proxy (Optional: Pangolin / Traefik / Caddy)"] --> Web["oryven-web (Nginx + React SPA)"]
  Web -->|"Proxy /api/* & /health"| Api["oryven-api (Bun + Hono + OpenAPI)"]
  Api --> Pg[("oryven-postgres (PostgreSQL 17)")]
  Worker["oryven-worker (Bun Background Worker)"] -->|"FOR UPDATE SKIP LOCKED"| Pg
  Worker -.->|"Future M4+"| PluginHost["Out-of-process Plugin Runtime"]
  PluginHost -.->|"Official /api/v1 + scoped token"| Api
```

## Key Architectural Decisions

1. **Modular monolith over microservices:** Single deployable API + single background worker keep self-hosting simple (4 containers total in v1) while enforcing strict internal module boundaries.
2. **PostgreSQL for queue and outbox:** No Redis is required in v1. `job_queue` uses `FOR UPDATE SKIP LOCKED` for safe concurrent job claiming, and `event_outbox` enables transactional outbox event delivery.
3. **Shared workspace contracts:** `@oryven/shared` and `@oryven/api-client` eliminate manual type duplication between backend Zod/OpenAPI definitions and the React frontend.
4. **Reverse-proxy agnostic:** `oryven-web` binds to `127.0.0.1:8080` by default and respects standard `X-Forwarded-*` headers, working behind Pangolin, Traefik, Caddy, or Nginx without coupling to any specific infrastructure.
