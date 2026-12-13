import { createHash } from "node:crypto";
import { fileURLToPath } from "node:url";
import { cloudflare } from "@cloudflare/vite-plugin";
import vinext from "vinext";
import { build, defineConfig, type Plugin } from "vite";

const WIDGET = fileURLToPath(new URL("../widget/", import.meta.url));
const WIDGET_MODULE = "virtual:papertwig-widget";

// The embed loader (Phase 5 slice 1), built from apps/widget with its own config (which
// holds the 5 KB budget) whenever this app builds or `vite dev` first serves it, so every
// path to a Worker (pnpm build, cf build, dev, e2e) carries the current loader. The routes
// /w.js and /w/<hash>.js import it as { file, code } (lib/loader.ts).
function widget(): Plugin {
  const resolved = `\0${WIDGET_MODULE}`;
  return {
    name: "papertwig-widget",
    resolveId: (id) => (id === WIDGET_MODULE ? resolved : undefined),
    async load(id) {
      if (id !== resolved) return;
      this.addWatchFile(`${WIDGET}src/index.ts`);
      this.addWatchFile(`${WIDGET}src/messages.ts`);
      const out = await build({
        root: WIDGET,
        configFile: `${WIDGET}vite.config.ts`,
        mode: "production",
        build: { write: false },
      });
      const chunk = (Array.isArray(out) ? out : [out])
        .flatMap((o) => ("output" in o ? o.output : []))
        .find((o) => o.type === "chunk");
      if (!chunk) throw new Error("The widget build produced no script");
      const hash = createHash("sha256").update(chunk.code).digest("hex").slice(0, 12);
      return `export const file = ${JSON.stringify(`${hash}.js`)};\nexport const code = ${JSON.stringify(chunk.code)};\n`;
    },
  };
}

// Fixed ports so the apps run side by side (see AGENTS.md, Commands). The workerd
// inspector is on in dev only, so `pnpm e2e` (preview) can run while `pnpm dev` does.
export default defineConfig(({ isPreview }) => ({
  // Local env values come from secrets/.env (see secrets/.env.example). The Worker gets
  // only the secrets its cloudflare.config.ts declares.
  envDir: "../../secrets",
  server: { port: 5174, strictPort: true },
  preview: { port: 4302, strictPort: true },
  plugins: [
    widget(),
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
