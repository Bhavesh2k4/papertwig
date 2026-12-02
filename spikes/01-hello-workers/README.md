# Spike 01: Hello Workers

Throwaway. Proves a Server Component, a route handler and a Server Action work on
Cloudflare Workers through vinext.

Created with:

```sh
pnpm create vinext-app@1.1.0 01-hello-workers --platform cloudflare \
  --name papertwig-spike-01 --data-cache none --cdn-cache none \
  --image-optimization none --no-prerender --no-warm-cache --use-pnpm --disable-git --yes
pnpm approve-builds workerd && pnpm install
```

## Commands

- `pnpm typecheck`, `pnpm build`
- `pnpm start --port 4173` runs the built Worker locally in workerd
- `node smoke.mjs <base-url>` checks the page and `/api/hello`
- `pnpm exec vinext-cloudflare deploy --preview` deploys (needs `pnpm exec cf login`)

Deployed: https://papertwig-spike-01.bhavesh-oct2k4.workers.dev
(`--preview` sets the config mode; it deploys to the Worker's normal URL.)
