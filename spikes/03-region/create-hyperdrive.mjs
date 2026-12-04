// Spike only: creates one Hyperdrive config per region from .env (git-ignored).
// Never prints the password.
import { execFileSync } from "node:child_process";
process.loadEnvFile(".env");
for (const key of ["SG", "FRA", "USE1"]) {
  const u = new URL(process.env[key]);
  const name = `papertwig-region-${key.toLowerCase()}`;
  try {
    const out = execFileSync("npx", ["cf", "hyperdrive", "create", "--name", name,
      "--origin-scheme", "postgresql", "--origin-host", u.hostname, "--origin-port", "5432",
      "--origin-database", u.pathname.slice(1), "--origin-user", u.username,
      "--origin-password", decodeURIComponent(u.password)], { encoding: "utf8" });
    const id = out.match(/[0-9a-f]{32}/)?.[0]; if (!id) console.log(out.replace(/npg_\w+/g, "npg_***").slice(0, 600));
    console.log(name, id ?? "no id in output");
  } catch (e) {
    console.log(name, "FAILED", String(e.stdout ?? "").replace(/npg_\w+/g, "npg_***").slice(0, 400));
  }
}
