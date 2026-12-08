# @papertwig/ui

Theme tokens, shadcn components (Base UI, restyled), Papertwig pieces, the logo and bird
marks, and the bird sketches. Rules: `docs/DESIGN.md`.

## Use

- Styles: each app's `app/globals.css` has `@import "@papertwig/ui/theme.css";`.
  Use the Tailwind names (`bg-background`, `text-tool-ink`, `bg-blue-100`), never raw hex
  values (a test enforces it).
- Tool colour: put `data-tool="forms" | "feedback" | "testimonials"` on a page or section;
  `bg-tool`, `bg-tool-soft`, `bg-tool-muted`, `text-tool-ink` and friends follow it.
- Components: `import { Button } from "@papertwig/ui/components/button";`. Papertwig
  pieces: `components/typography` (`Display`, `Accent`, `Highlight`, `Eyebrow`),
  `components/sticker`, `components/section`.
- Dashboard: `components/sidebar` (shadcn, sheet below 768px), `components/page-header`,
  `components/empty-state` (tool sketch, one action). The full shell is in
  `apps/app/app/dashboard/layout.tsx`.
- Links that look like buttons: `<Link className={buttonVariants()}>`, not
  `<Button render={<Link />}>` (that gives the link `role="button"`).
- Marks: `import { Logo, BirdMark } from "@papertwig/ui/marks";` for nav, landing and tool
  pages, favicons.
- Sketches (in-app moments only): `<Bird bird="owl" size={128} alt="" />` from
  `@papertwig/ui/bird`. Sizes 64 to 256. Below 64px use a Lucide icon.
- Every component and state: `pnpm dev`, then http://localhost:5173/dev/ui (dev only).

## Public form renderer

`import { FormRenderer } from "@papertwig/ui/form";` with a parsed `FormDefinition`,
`hidden` (from core's `hiddenFromLink`), `onSubmit`, and optionally `upload` and
`imageUrl`. It is a client component; never import `@papertwig/core`'s root or `zod` at
runtime under `src/form` (a test checks). Samples: `pnpm dev`, then
http://localhost:5173/dev/form (dev only).

## Add a shadcn component

```sh
cd packages/ui
pnpm exec shadcn add <name>
```

Review the diff before keeping it: shadcn may add packages (it added `next-themes`, which
we removed) or write `pnpm-workspace.yaml`. Run `pnpm test`; the contrast test checks any
new tinted classes.

## Remake the bird WebP files

Sources are `assets/illustrations/*.png` (owner's drawings). Needs `cwebp` (Homebrew
`webp`). From the repo root, for each bird and size (256, 512), resize the longer side:

```sh
cwebp -q 85 -m 6 -resize 256 0 assets/illustrations/magpie.png -o packages/ui/src/birds/magpie-256.webp
cwebp -q 85 -m 6 -resize 0 256 assets/illustrations/owl.png -o packages/ui/src/birds/owl-256.webp
```

(`-resize W 0` for landscape sketches, `0 H` for portrait; the owl is portrait.)
