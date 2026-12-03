import { runMigrations } from "../src/migrate.ts";
import { runScript } from "./env.ts";

await runScript(async (url) => {
  await runMigrations(url);
  console.log("Migrations applied.");
});
