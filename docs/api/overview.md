# API Overview

All application API endpoints are versioned under `/api/v1` and documented with OpenAPI 3.1.

## Milestone 0 Endpoints

| Method | Path | Description |
| --- | --- | --- |
| `GET` | `/health` | Process liveness probe (`200 OK`) |
| `GET` | `/ready` | Readiness probe verifying PostgreSQL connectivity (`200` or `503`) |
| `GET` | `/api/v1/health` | Versioned liveness check |
| `GET` | `/api/v1/system` | Platform metadata, active/planned media types, module readiness |
| `GET` | `/api/v1/openapi.json` | Machine-readable OpenAPI 3.1 specification |

## Standard Conventions

- **Validation:** Every request and response schema is defined with Zod in `@oryven/shared` or module schemas.
- **Error Envelope:**
  ```json
  {
    "error": {
      "code": "NOT_FOUND",
      "message": "Route GET /api/v1/unknown was not found",
      "requestId": "uuid"
    }
  }
  ```
- **Rate Limiting:** Configured via `RATE_LIMIT_MAX` and `RATE_LIMIT_WINDOW_MS`, emitting `X-RateLimit-Limit`, `X-RateLimit-Remaining`, and `X-RateLimit-Reset` headers.
- **Typed Client:** `@oryven/api-client` (`OryvenApiClient`) shares schemas directly with the backend so frontend and external integrations never duplicate DTOs manually.
