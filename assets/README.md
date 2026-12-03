# Assets

Papertwig has three tools, each with one bird. The owner designed the marks and drew the
sketches.

| Tool | Bird | Colour | Sketch |
|---|---|---|---|
| Forms (with a waitlist template) | Magpie | blue | `illustrations/magpie.png` |
| Feedback board, roadmap and changelog | Owl | yellow | `illustrations/owl.png` |
| Testimonials | Parrot | pink | `illustrations/parrot.png` |

## Logo and bird marks

Flat SVG shapes from the owner's landing design (`docs/design/landing-reference.html`),
built as React components in `packages/ui/src/marks.tsx`: `Logo` (twig mark plus the
lowercase wordmark), `LogoMark` and `BirdMark`.

- Use them in the nav, on the landing and tool pages, in the tool switcher and for
  favicons.
- Colours come from theme tokens. Do not change the shapes.

## Sketches (`illustrations/`)

Clean pen line art with one small green leaf. Transparent PNG, about 1000px on the long
side.

- Only for in-app moments: empty states, onboarding, success screens. Not on marketing
  pages (use the marks there).
- Use at 64px or larger. For smaller spots use a Lucide icon.
- Served as pre-sized WebP from `packages/ui/src/birds/` through the `Bird` component.
  Keep the PNG as the source.
- The ink is dark. On a dark surface, put the sketch on a light card. Do not recolour it.
- Never scatter birds as background decoration.

## Rules

- A new bird, mark or sketch: ask the owner first. Sketches keep the same style: one
  bird, one leaf, plain white background, then remove the background.
- Never use another site's artwork.
