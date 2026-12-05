# @papertwig/platform

Typed wrappers for Cloudflare bindings, and env validation. The only place bindings are read.

- `parseEnv(schema, source)`: validates env values with Zod. Empty strings count as
  missing; the error names variables only, never values.
- `requestId(headers)`, `cfRay(value)`, `REQUEST_ID_HEADER`: request IDs (`cf-ray`,
  else a UUID). A client's own `x-request-id` is never trusted.
- `log.info|warn|error(event, fields)`, `formatLog`: one JSON line per event; primitive
  values, long strings cut, sensitive keys redacted.
- `logRequestError`: the body of each app's `onRequestError`.

- `withDb(hyperdrive, waitUntil, fn)` (`/db`): one `pg` client per request through
  Hyperdrive, closed after the response.
- `hyperdriveId(mode)`, `outboxQueue(mode)`, `LOCAL_DATABASE_URL` (`/resources`): the
  Cloudflare resources each `cloudflare.config.ts` binds, per build mode.

Bindings come from `cloudflare:workers`, whose types exist only inside each app, so each
app has one file that reads them and hands them here (`apps/app/lib/server.ts`,
`apps/jobs/src/index.ts`). No other file reads `env`.
