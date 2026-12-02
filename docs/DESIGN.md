# Design system

**Direction: warm, calm, product-first.** Take one or two ideas from each
reference. Do not copy their colours, artwork, words or layout pixel for pixel.

## References

Notes from Youform and CodeFast come from viewing the live pages. MailCheap notes
come from its page text and extracted styles only; open it yourself to confirm.

| Reference | Take | Leave out |
|---|---|---|
| [youform.com](https://youform.com/) | Warm paper background; headline in two voices (bold sans, then italic serif); small uppercase section label; a **live demo** near the top; softly tinted feature cards | Doodles, floating bottom bar, very long page, several competing buttons |
| [codefa.st](https://codefa.st/) | One idea per screen with generous space; one highlighted phrase per headline; a single repeated button; one dark "old way vs new way" section | Discount badge and countdown, emoji art, many testimonial blocks |
| [mailcheap.ai](https://mailcheap.ai/) | Neutral sans and serif pairing; black primary button; real product UI as proof; price comparison with plain arithmetic; short founder note | The long run of feature blocks |

## Birds

Each tool has one bird: Magpie (Forms),
Owl (Owl Board), Parrot (Parrot Wall). Files are in `assets/` (see `assets/README.md`).

- Hand-drawn sketches (`assets/illustrations/*.png`) at 64px and up: home page, tool
  pages, empty states. For small spots use Lucide icons.
- There is no logo yet: use the wordmark "Papertwig" (Geist semibold) until the owner
  supplies one.
- Never scatter them as background decoration. Do not recolour or redraw them. A new
  bird needs the owner's approval.

## Tokens (put in `packages/ui/theme.css`, mapped to shadcn variables)

```css
:root {
  --background: #faf9f6;
  --foreground: #1c1d1a;
  --card: #ffffff;
  --card-foreground: #1c1d1a;
  --popover: #ffffff;
  --popover-foreground: #1c1d1a;
  --primary: #1c1d1a;
  --primary-foreground: #faf9f6;
  --secondary: #f1efe8;
  --secondary-foreground: #1c1d1a;
  --muted: #f1efe8;
  --muted-foreground: #5c5e57;
  --accent: #f1efe8;
  --accent-foreground: #1c1d1a;
  --destructive: #b3261e;
  --border: #e6e3da;
  --input: #8a8c82;
  --ring: #1f6f5c;
  --brand: #1f6f5c;      /* links, active states, charts */
  --highlight: #ffd9a8;  /* marker under one headline phrase */
  --tint-sage: #e9f0e4;  /* Magpie Forms, waitlist */
  --tint-sand: #f7eedd;  /* Owl Board */
  --tint-lilac: #eeeaf6; /* Parrot Wall */
  --radius: 0.625rem;    /* controls 10px; cards 16px */
}
```

Light theme only in V1.

## Type

- UI and body: **Geist** (`@fontsource-variable/geist`).
- Accent: **Newsreader italic**, only for the second headline line on marketing pages.
- Marketing: display 56/60 (mobile 36/40), H2 40/44 (28/34), body 18/28.
- Dashboard: body 14/20, page title 22/28.
- Line length at most 65 characters.

## Layout

- 8px spacing grid. Marketing container 1080px, text column 640px.
- Section padding 112px desktop, 64px mobile.
- Borders before shadows. One soft shadow level for floating things.

## Calm checklist (every page must pass)

- [ ] One primary action visible per screen
- [ ] No popups, sticky bottom bars, countdowns, confetti or autoplay
- [ ] Two typefaces at most; one highlight per headline
- [ ] At most three bullets per feature; no paragraph over three lines on desktop
- [ ] At most two tinted surfaces visible at once
- [ ] Motion under 200 ms, only in response to the user; respect reduced motion
- [ ] Removing any one element would make the page worse

## Home page (seven sections, no more)

1. Header: logo, Tools, Pricing, Log in, one button.
2. Hero: label, two-line headline, one sentence, one button, one text link.
3. Live demo: a working waitlist inside a framed card.
4. Three tools: tabs, each with one real screenshot and three bullets.
5. Stack comparison: separate subscriptions versus one kit. Use prices you
   checked yourself, with the date.
6. Founder note. Add customer quotes only when real and permitted; until then,
   show nothing.
7. Pricing (annual selected), up to six questions, final button, footer.

Headline pattern (write your own words):
`Launch with a list.` / *`Grow it from one place.`*

## Tool landing pages

`/forms`, `/feedback`, `/testimonials` use one template driven by a
content object: hero, live demo, three benefits, short comparison, pricing, FAQ.
Each ends with "also included". Publish a page only when its tool works. `/waitlist` is an
extra entry page for the Forms tool, showing the waitlist template.

## Dashboard

- Start from a shadcn sidebar block. Neutral surfaces, brand colour only for state.
- Lists use the shadcn data table. Empty states explain and offer one action.
- Form builder: three panes (questions, live preview, settings). On mobile, tabs.
- First run: pick a template, edit the title, publish, copy link.

## Public pages and widgets

- Customer logo and one brand colour. Compute a readable text colour for it.
- Large touch targets (44px), Enter to continue in step mode, visible progress.
- Badge is small and quiet. No other advertising.
