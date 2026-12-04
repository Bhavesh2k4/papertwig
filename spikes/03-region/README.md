# Spike 03: database region and Worker placement (Phase 1 slice 5, step 0)

Throwaway. One Worker per Neon region (`cf deploy -m <sg|fra|use1>-<off|on>`), each with
its own Hyperdrive config (caching off, direct host). `GET /ping` opens one `pg` client and
runs five `SELECT 1`. `measure.mjs` sends 5 warm-up then 50 sequential requests per Worker.
`create-hyperdrive.mjs` made the configs from a git-ignored `.env` (deleted).

All Workers, Hyperdrive configs and the three Neon test projects were deleted on
2026-12-04 after the test; the IDs in `cloudflare.config.ts` no longer exist.

Results, 2026-12-04, from the owner's machine in India (every request entered at MRS):

| Region | Placement | Ran in | Query p50 | Round trip p50 / p95 |
|---|---|---|---|---|
| Singapore | off | MRS | 144 ms | 885 / 939 ms |
| Frankfurt | off | MRS | 24 ms | 257 / 308 ms |
| US East | off | MRS | 98 ms | 645 / 718 ms |
| Singapore | targeted | SIN | 5 ms | 330 / 454, 324 / 419 ms |
| Frankfurt | targeted | FRA | 4-5 ms | 209 / 293, 190 / 216 ms |
| US East | targeted | IAD | 4-5 ms | 284 / 322, 270 / 397 ms |

Server time per request with placement: 26-33 ms p50 in every region. 0 failures in 450.
