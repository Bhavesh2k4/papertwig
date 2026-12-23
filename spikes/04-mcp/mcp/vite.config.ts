import { cloudflare } from "@cloudflare/vite-plugin";
import { defineConfig } from "vite";

// Local values come from secrets/.env; the Worker gets only what cloudflare.config.ts declares.
export default defineConfig({
  envDir: "../../../secrets",
  server: { port: 5182, strictPort: true, allowedHosts: [".trycloudflare.com"] },
  plugins: [cloudflare({ inspectorPort: 9252 })],
});
