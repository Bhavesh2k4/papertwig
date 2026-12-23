import { cloudflare } from "@cloudflare/vite-plugin";
import { defineConfig } from "vite";

// Fixed ports so the apps run side by side (AGENTS.md, Commands). `pnpm dev` serves the MCP
// Worker on :5177; the local build for pnpm e2e on :4303. The workerd inspector is on in
// dev only, so pnpm e2e (preview) can run while pnpm dev does.
export default defineConfig(({ isPreview }) => ({
  // Local env values come from secrets/.env (see secrets/.env.example). The Worker gets
  // only the secrets its cloudflare.config.ts declares.
  envDir: "../../secrets",
  server: { port: 5177, strictPort: true },
  preview: { port: 4303, strictPort: true },
  plugins: [cloudflare({ inspectorPort: isPreview ? false : 9244 })],
}));
