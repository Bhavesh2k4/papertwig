# @papertwig/platform

Typed wrappers for Cloudflare bindings, and env validation. The only place bindings are read.

- `parseEnv(schema, source)`: validates env values with Zod. Empty strings count as
  missing; the error names variables only, never values.

No bindings yet. See `docs/ARCHITECTURE.md`.
