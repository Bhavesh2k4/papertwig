import { runRemoteMigrations } from "../src/migrate.ts";
import { checkRemoteTarget } from "../src/remote.ts";

// Deploy workflow only. Reads CI, MIGRATE_TARGET and DATABASE_URL from the job's
// environment (GitHub environment secrets), never from a file.
const check = checkRemoteTarget(process.env);
if (!check.ok) {
  console.error(`Refusing to migrate: ${check.error}`);
  process.exit(1);
}
console.log(`Migrating ${check.target} (${check.host})...`);
await runRemoteMigrations(check.databaseUrl);
console.log(`Migrations applied to ${check.target}.`);
