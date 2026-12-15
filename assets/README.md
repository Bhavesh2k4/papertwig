# Assets

Papertwig has three tools, each with one plant (owner, 2026-12-15; they were birds before).

| Tool | Plant | Colour |
|---|---|---|
| Forms (with a waitlist template) | Pitcher plant | blue |
| Feedback board, roadmap and changelog | Acorn | yellow |
| Testimonials | Dandelion | pink |

## Logo and plant marks

Both are drawn as React components in `packages/ui/src/marks.tsx`, so there are no image
files to keep here:

- `Logo` (the wordmark) and `LogoMark` (the Sprout), from the owner's design files in
  `docs/design/brand/`.
- `PlantMark`, line drawings made from the owner's three references (2026-12-15). One SVG
  serves every size, from 12px in a tool tile to 256px; from 48px up the lines stay
  about 3px wide. Colours are the fixed `--plant-*` tokens in `packages/ui/theme.css`.

## Rules

- A new plant or mark: ask the owner first.
- Never scatter plants as background decoration. Do not recolour them.
- Never use another site's artwork.
