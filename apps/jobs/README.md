# @papertwig/jobs

Worker for the outbox queue consumer and scheduled tasks. See `docs/ARCHITECTURE.md`.

- `queue`: processes each message's outbox row (`processOutboxMessage` in `packages/db`)
  with the handlers in `src/handlers.ts`. 5 retries 30 s apart, then the dead-letter queue.
- `scheduled` (every minute): re-enqueues unprocessed rows older than 2 minutes.
- `fetch`: 404. No public HTTP surface.

Locally, `pnpm dev` runs it on :5175. Not yet tried locally: whether a message the app
sends reaches this consumer across the two dev servers.
