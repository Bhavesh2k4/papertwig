import { workerName } from "./worker-name.ts";

// Cloudflare resources per build mode, used by the cloudflare.config.ts files. Preview and
// production never share a database or a queue.

// Hyperdrive config IDs (caching off, direct Neon host; ARCHITECTURE.md). Not secrets: an
// ID is useless without the account's API token.
// TODO(owner): replace both placeholders with the IDs from `cf hyperdrive create`. A
// deploy with a placeholder fails, because no such config exists.
const HYPERDRIVE_IDS = {
  preview: "00000000000000000000000000000001",
  production: "00000000000000000000000000000002",
} as const;

// `vite dev`, `cf workers types` and local builds connect to the Docker database through
// the binding's dev connection string; the ID is then never used.
export function hyperdriveId(mode: string | undefined): string {
  workerName("check", mode);
  return mode === "preview" ? HYPERDRIVE_IDS.preview : HYPERDRIVE_IDS.production;
}

// Local Docker Postgres (docker-compose.yml). Its password is the documented dev value,
// not a secret; the database listens on 127.0.0.1 only.
export const LOCAL_DATABASE_URL = "postgres://postgres:postgres@localhost:5434/papertwig";

// The outbox queue and its dead-letter queue (`-preview` suffix in preview).
export function outboxQueue(mode: string | undefined): { name: string; deadLetter: string } {
  const name = workerName("papertwig-outbox", mode);
  return { name, deadLetter: `${name}-dlq` };
}
