// The HTML a customer pastes to show a form on their own site (Phase 5 slice 1): the form
// inline, or a button that opens it in a dialog, plus the loader from the project's pages
// host (apps/widget). Built from the form's hosted address. Phase 7 slice 9: the feedback
// launcher, from the same loader; Phase 10: the Roadmap or the Changelog in the page. No Zod, so client code may import it.

const escapeHtml = (s: string) =>
  s
    .replaceAll("&", "&amp;")
    .replaceAll('"', "&quot;")
    .replaceAll("<", "&lt;")
    .replaceAll(">", "&gt;");

/** Both snippets for the form at `formUrl` (`https://acme.papertwig.link/waitlist`). */
export function embedSnippets(formUrl: string, label: string): { inline: string; popup: string } {
  const url = new URL(formUrl);
  const slug = escapeHtml(decodeURIComponent(url.pathname.slice(1)));
  const script = `<script src="${escapeHtml(`${url.origin}/w.js`)}" async></script>`;
  return {
    inline: `<div data-papertwig-form="${slug}"></div>\n${script}`,
    popup: `<button type="button" data-papertwig-popup="${slug}">${escapeHtml(label)}</button>\n${script}`,
  };
}

/** The words on the launcher's button unless its code says others (apps/widget's default). */
export const LAUNCHER_LABEL = "What's new";
export const LAUNCHER_LABEL_MAX = 30;

/**
 * The feedback launcher for the project whose pages are at `origin`
 * (`https://acme.papertwig.link`), with `label` on its button.
 */
export function launcherSnippet(origin: string, label = ""): string {
  const words = label.trim();
  const own =
    words === "" || words === LAUNCHER_LABEL ? "" : ` data-papertwig-label="${escapeHtml(words)}"`;
  const script = `<script src="${escapeHtml(`${new URL(origin).origin}/w.js`)}" async></script>`;
  return `<div data-papertwig-feedback${own}></div>\n${script}`;
}

/** The board's tabs a site can show in its own page (`/embed/roadmap`, `/embed/changelog`). */
export const BOARD_EMBEDS = ["roadmap", "changelog"] as const;
export type BoardEmbed = (typeof BOARD_EMBEDS)[number];

/** One of them, in the page where the code is put. */
export function boardSnippet(origin: string, tab: BoardEmbed): string {
  const script = `<script src="${escapeHtml(`${new URL(origin).origin}/w.js`)}" async></script>`;
  return `<div data-papertwig-board="${tab}"></div>\n${script}`;
}
