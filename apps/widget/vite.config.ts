import { defineConfig, type Plugin } from "vite";

// Builds the embed loader (src/index.ts) into one self-contained script. The pages app
// builds it through this config and serves it under a name from its content (Phase 5
// slice 1; apps/pages/vite.config.ts); `pnpm --filter @papertwig/widget build` writes
// dist/loader.js to look at. Either way the build fails above the 5 KB gzip budget
// (ARCHITECTURE, Performance budgets).

export const MAX_GZIP_BYTES = 5 * 1024;

async function gzipSize(code: string): Promise<number> {
  const stream = new Blob([code]).stream().pipeThrough(new CompressionStream("gzip"));
  return (await new Response(stream).arrayBuffer()).byteLength;
}

function sizeBudget(): Plugin {
  return {
    name: "papertwig-widget-size",
    async generateBundle(_options, bundle) {
      for (const file of Object.values(bundle)) {
        if (file.type !== "chunk") continue;
        const size = await gzipSize(file.code);
        if (size > MAX_GZIP_BYTES) {
          this.error(`${file.fileName} is ${size} bytes gzipped, over ${MAX_GZIP_BYTES}`);
        }
        this.info(`${file.fileName}: ${size} bytes gzipped (budget ${MAX_GZIP_BYTES})`);
      }
    },
  };
}

export default defineConfig({
  logLevel: "warn",
  build: {
    lib: {
      entry: "src/index.ts",
      formats: ["iife"],
      name: "papertwigLoader",
      fileName: () => "loader.js",
    },
    outDir: "dist",
    emptyOutDir: true,
  },
  plugins: [sizeBudget()],
});
