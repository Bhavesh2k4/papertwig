import { workerName } from "./worker-name.ts";

// Cloudflare resources per build mode, used by the cloudflare.config.ts files. Preview and
// production never share a database or a queue.

// Hyperdrive configs `papertwig-preview` and `papertwig-production` (caching off, direct
// Neon host; ARCHITECTURE.md). Not secrets: an ID is useless without the account's token.
const HYPERDRIVE_IDS = {
  preview: "d995f7bdeaac4102a18c00848174f443",
  production: "6a42e68e68d2467f9b7b92588643c1e4",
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
