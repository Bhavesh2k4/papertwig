# @papertwig/ui

Theme tokens, shadcn components (Base UI, restyled), Papertwig pieces, the logo and the
plant marks. Rules: `docs/DESIGN.md`.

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
  `components/empty-state` (tool plant, one action). The full shell is in
  `apps/app/app/dashboard/layout.tsx`.
- Links that look like buttons: `<Link className={buttonVariants()}>`, not
  `<Button render={<Link />}>` (that gives the link `role="button"`).
- Marks: `import { Logo, PlantMark } from "@papertwig/ui/marks";`. One plant per tool
  (`plantOfTool`): `<PlantMark plant="acorn" size={128} />`, any size from 12 to 256.
  Decorative unless you pass `title`.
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
