// Project rules with no Zod import, so client components can show them without shipping
// Zod to the browser (ARCHITECTURE.md, performance budgets). project.ts builds the schemas.

export const SLUG_MIN = 3;
export const SLUG_MAX = 40;
export const NAME_MAX = 60;
/** A form's slug: its path on the project's address, unique within the project. */
export const FORM_SLUG_MAX = 60;

// Lower-case letters and digits in groups joined by single hyphens: no hyphen at either
// end and no `--`, which also refuses punycode (`xn--`) lookalikes. The database has the
// same rule as a check constraint.
export const SLUG_PATTERN = /^[a-z0-9]+(?:-[a-z0-9]+)*$/;

// Subdomains we keep for ourselves (DECISIONS.md, Phase 0 slice 6, plus slice 2's list).
export const RESERVED_SLUGS: ReadonlySet<string> = new Set([
  "www",
  "app",
  "api",
  "admin",
  "mail",
  "docs",
  "blog",
  "status",
  "auth",
  "login",
  "dashboard",
  "billing",
  "support",
  "help",
  "abuse",
  "security",
  "cdn",
  "static",
  "assets",
  "papertwig",
]);

/**
 * The address the create form fills in from a project's name, until the address is typed
 * by hand: lower-case ASCII letters and digits joined by single hyphens, accents dropped.
 * Empty when nothing is left (a name in another script). Only a suggestion: the server
 * still checks it (taken, reserved, too short).
 */
export function suggestProjectSlug(name: string): string {
  return name
    .normalize("NFKD")
    .replace(/[̀-ͯ]/g, "")
    .toLowerCase()
    .replace(/[^a-z0-9]+/g, "-")
    .replace(/^-+/, "")
    .slice(0, SLUG_MAX)
    .replace(/-+$/, "");
}
