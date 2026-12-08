import { cloudflare } from "@cloudflare/vite-plugin";
import vinext from "vinext";
import { defineConfig } from "vite";

// Fixed ports so the apps run side by side (see AGENTS.md, Commands). The workerd
// inspector is on in dev only, so `pnpm e2e` (preview) can run while `pnpm dev` does.
export default defineConfig(({ isPreview }) => ({
  // Local env values come from secrets/.env (see secrets/.env.example). The Worker gets
  // only the secrets its cloudflare.config.ts declares.
  envDir: "../../secrets",
  server: { port: 5174, strictPort: true },
  preview: { port: 4302, strictPort: true },
  plugins: [
    vinext(),
    cloudflare({
      // One local state folder for app, pages and jobs, so they share local R2 and KV as
      // the deployed Workers share the real ones (an image the dashboard stores is served
      // by the pages Worker). Git-ignored.
      persistState: { path: "../../.cloudflare/state" },
      inspectorPort: isPreview ? false : 9242,
      viteEnvironment: {
        name: "rsc",
        childEnvironments: ["ssr"],
      },
    }),
  ],
}));
