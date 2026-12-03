import { cloudflare } from "@cloudflare/vite-plugin";
import { defineConfig } from "vite";

// Fixed ports (including the workerd inspector) so the apps can run side by side.
export default defineConfig({
  // Local env values come from secrets/jobs/.env (see secrets/jobs/.env.example).
  envDir: "../../secrets/jobs",
  server: { port: 5175, strictPort: true },
  plugins: [cloudflare({ inspectorPort: 9243 })],
});
