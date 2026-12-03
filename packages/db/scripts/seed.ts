import { seed } from "../src/seed.ts";
import { runScript } from "./env.ts";

await runScript(async (url) => {
  await seed(url);
  console.log("Seed data in place.");
});
