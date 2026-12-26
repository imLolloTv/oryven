# Monitoring & Observability (Milestone 0)

Oryven services emit structured JSON logs to `stdout`/`stderr` with automatic redaction of sensitive keys (`password`, `secret`, `token`, `authorization`, `cookie`, `apiKey`, `databaseUrl`).

## Endpoints

| Service         | Endpoint                             | Purpose                                                           |
| --------------- | ------------------------------------ | ----------------------------------------------------------------- |
| `oryven-api`    | `GET /health`                        | Health check including PostgreSQL status (`200` / `503 degraded`) |
| `oryven-api`    | `GET /ready`                         | PostgreSQL connectivity readiness probe (`200` / `503 not_ready`) |
| `oryven-api`    | `GET /api/v1/health`                 | Pure process liveness probe (`200`, does not check PostgreSQL)    |
| `oryven-worker` | `GET /health` (internal port `3002`) | Worker loop & PostgreSQL status                                   |
| `oryven-web`    | `GET /` (port `80`)                  | Static SPA availability                                           |

## Docker Log Rotation

`docker-compose.yml` configures `json-file` logging with `max-size: 10m` and `max-file: 5` per service.
