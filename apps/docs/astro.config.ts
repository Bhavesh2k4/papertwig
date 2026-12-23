import starlight from "@astrojs/starlight";
import { defineConfig } from "astro/config";

// Papertwig's customer docs (Phase 5 exit gate; DECISIONS 2026-12-16): static pages built
// by Starlight and served from docs.papertwig.com by an assets-only Worker
// (cloudflare.config.ts). Light only, like the app: our colours and fonts come from
// src/styles/docs.css, and the theme switch is removed (src/components).
export default defineConfig({
  site: "https://docs.papertwig.com",
  integrations: [
    starlight({
      title: "Papertwig docs",
      description:
        "How to embed Pitcher Forms on your site, receive its webhooks and connect your AI app.",
      // The wordmark is decorative: the link is named by the hidden site title.
      logo: { src: "./src/assets/wordmark.svg", alt: "", replacesTitle: true },
      favicon: "/favicon.svg",
      customCss: ["./src/styles/docs.css"],
      components: {
        ThemeProvider: "./src/components/ThemeProvider.astro",
        ThemeSelect: "./src/components/ThemeSelect.astro",
      },
      // Long lines wrap, so code reads on a phone without scrolling sideways.
      expressiveCode: { themes: ["github-light"], defaultProps: { wrap: true } },
      sidebar: [
        { label: "Getting started", items: ["index"] },
        { label: "AI apps", items: ["ai-apps"] },
        {
          label: "Forms",
          items: [
            "forms/embed",
            "forms/allowed-sites",
            {
              label: "Webhooks",
              items: ["webhooks/receive", "webhooks/verify"],
            },
          ],
        },
      ],
    }),
  ],
});
