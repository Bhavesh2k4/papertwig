# Spike 02: jobs Worker

Throwaway. Queue consumer and cron sweeper for the outbox in `spikes/01-hello-workers`,
whose modules it imports by relative path. No fetch handler, no workers.dev URL.

- `pnpm install`, `pnpm exec cf workers types`, `pnpm typecheck`, `pnpm build`
- `.dev.vars`: `OUTBOX_KEY` (same as spike 01), `RESEND_API_KEY`, `SPIKE_FAIL_AFTER_EFFECT`
  (`1` makes the first attempt of each `spike.effect` job fail after its effect).
- `pnpm dev --port 8791` runs it on local Postgres. Run the cron by hand:
  `curl -X POST 'http://localhost:8791/cdn-cgi/local/explorer/api/local/scheduled?worker=papertwig-spike-jobs' -H 'content-type: application/json' -d '{"cron":"* * * * *"}'`
