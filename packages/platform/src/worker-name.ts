// Worker names per build mode, used by every cloudflare.config.ts. Preview and production
// are separate Workers, so a preview deploy can never replace production. Any other mode
// throws, so a typo such as `--mode prod` fails instead of deploying to production.
// `undefined` is what `cf workers types` passes; `development` is `vite dev`.
export function workerName(base: string, mode: string | undefined): string {
  switch (mode) {
    case "preview":
      return `${base}-preview`;
    case "production":
    case "development":
    case undefined:
      return base;
    default:
      throw new Error(`Unknown build mode "${mode}": use preview or production.`);
  }
}
