// Project rules with no Zod import, so client components can show them without shipping
// Zod to the browser (ARCHITECTURE.md, performance budgets). project.ts builds the schemas.

export const PAGES_DOMAIN = "papertwig.link";

export const SLUG_MIN = 3;
export const SLUG_MAX = 40;
export const NAME_MAX = 60;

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

export function projectHost(slug: string): string {
  return `${slug}.${PAGES_DOMAIN}`;
}
