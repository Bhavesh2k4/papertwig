# @papertwig/widget

The embed loader, in vanilla TypeScript (Phase 5 slice 1). It runs on customers' own pages
and puts iframes of `apps/pages` (`/embed/<form>`) where they ask for a form, and the
feedback launcher (`/embed/feedback`, Phase 7 slice 9), or the board's `/embed/roadmap` and
`/embed/changelog`.

- `src/index.ts`: the loader. `src/launcher.ts`: the feedback launcher's button and drawer.
  `src/messages.ts`: the messages between a frame and the loader, also imported by the
  pages app's embed page.
- `vite.config.ts`: one script, and the build fails above 5 KB gzipped.
- The pages app builds it through this config (see `apps/pages/vite.config.ts`) and serves
  it at `/w.js` and `/w/<hash>.js`. `pnpm --filter @papertwig/widget build` writes
  `dist/loader.js` to look at.

Details: `docs/ARCHITECTURE.md` and `docs/DECISIONS.md` (2026-12-13, Phase 5 slice 1).
