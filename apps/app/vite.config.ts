import { cloudflare } from "@cloudflare/vite-plugin";
import vinext from "vinext";
import { defineConfig } from "vite";

// Fixed ports so the apps run side by side (see AGENTS.md, Commands). The workerd
// inspector is on in dev only, so `pnpm e2e` (preview) can run while `pnpm dev` does.
export default defineConfig(({ isPreview }) => ({
  // Local env values come from secrets/app/.env (see secrets/app/.env.example).
  envDir: "../../secrets/app",
  server: { port: 5173, strictPort: true },
  preview: { port: 4301, strictPort: true },
  plugins: [
    vinext(),
    cloudflare({
      inspectorPort: isPreview ? false : 9241,
      viteEnvironment: {
        name: "rsc",
        childEnvironments: ["ssr"],
      },
    }),
  ],
}));
