# @papertwig/platform

Typed wrappers for Cloudflare bindings, and env validation. The only place bindings are read.

- `parseEnv(schema, source)`: validates env values with Zod. Empty strings count as
  missing; the error names variables only, never values.
- `requestId(headers)`, `cfRay(value)`, `REQUEST_ID_HEADER`: request IDs (`cf-ray`,
  else a UUID). A client's own `x-request-id` is never trusted.
- `log.info|warn|error(event, fields)`, `formatLog`: one JSON line per event; primitive
  values, long strings cut, sensitive keys redacted.
- `logRequestError`: the body of each app's `onRequestError`.

No bindings yet. See `docs/ARCHITECTURE.md`.
