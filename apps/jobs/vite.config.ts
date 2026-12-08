import { cloudflare } from "@cloudflare/vite-plugin";
import { defineConfig } from "vite";

// Fixed ports (including the workerd inspector) so the apps can run side by side.
export default defineConfig({
  // Local env values come from secrets/.env (see secrets/.env.example). The Worker gets
  // only the secrets its cloudflare.config.ts declares.
  envDir: "../../secrets",
  server: { port: 5175, strictPort: true },
  plugins: [
    cloudflare({
      // Shared with app and pages (their vite.config.ts): local R2 and KV in one place.
      persistState: { path: "../../.cloudflare/state" },
      inspectorPort: 9243,
    }),
  ],
});
