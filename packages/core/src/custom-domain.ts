// Custom domains (Phase 6 slice 6; DECISIONS 2026-12-16): a project's pages on a subdomain
// the customer owns, such as forms.example.com, through Cloudflare for SaaS. No Zod, so the
// dashboard's client components may import it.
//
// The customer adds two DNS records: a TXT record that proves the name is theirs (checked
// by us before anything is made at Cloudflare, so nobody can take a name someone else
// points at us), then a CNAME to `customers.` in this environment's custom hostnames zone
// (platform resources.ts), which Cloudflare needs to issue the certificate. Until the TXT
// record is found the claim is only a claim: several workspaces may hold one for the same
// name, the first to prove it wins, and an unproven claim goes after CLAIM_DAYS.

/** Days an unproven or unfinished claim is kept before it is removed. */
export const CLAIM_DAYS = 3;

/** Waiting for our TXT record; in Cloudflare waiting for the CNAME and certificate; live; off. */
export type DomainStatus = "pending" | "connecting" | "active" | "paused";

const LABEL = /^[a-z0-9](?:[a-z0-9-]{0,61}[a-z0-9])?$/;
const MAX_CHARS = 253;
// Our own domains, and names no customer can own.
const OURS = ["papertwig.link", "papertwig.com", "papertwigstg.page", "localhost", "workers.dev"];

export type HostnameResult = { ok: true; hostname: string } | { ok: false; error: string };

/**
 * Reads what a person typed as a custom domain: `forms.example.com`, also with
 * `https://` or a trailing slash or dot. Subdomains only (an apex name cannot have a
 * CNAME), so at least three labels; no IP addresses, ports, paths or our own domains.
 */
export function parseHostname(input: string): HostnameResult {
  const text = input
    .trim()
    .toLowerCase()
    .replace(/^https?:\/\//, "")
    .replace(/\/$/, "")
    .replace(/\.$/, "");
  const bad = { ok: false, error: "Enter a subdomain like forms.example.com." } as const;
  if (text.length === 0 || text.length > MAX_CHARS) return bad;
  const labels = text.split(".");
  if (!labels.every((l) => LABEL.test(l))) return bad;
  if (!/[a-z]/.test(labels.at(-1) ?? "")) return bad;
  if (OURS.some((d) => text === d || text.endsWith(`.${d}`))) {
    return { ok: false, error: "That address is Papertwig’s own." };
  }
  if (labels.length < 3) {
    return {
      ok: false,
      error: "Use a subdomain such as forms.example.com: a bare domain can’t point here.",
    };
  }
  return { ok: true, hostname: text };
}

/** The TXT record that proves the name is the customer's. */
export function ownershipRecord(hostname: string, token: string): { name: string; value: string } {
  return { name: `_papertwig.${hostname}`, value: `papertwig-verify=${token}` };
}

/** True when one of a TXT lookup's answers is this claim's value. */
export function hasOwnershipValue(answers: readonly string[], token: string): boolean {
  const want = `papertwig-verify=${token}`;
  return answers.some((a) => a.trim() === want);
}

/**
 * Custom domains a workspace may have connected: the plan's, plus extra domains bought as
 * an add-on (only Pro sells them; plans.ts extraDomainPrice).
 */
export function domainAllowance(included: number, extras: number, sellsExtras: boolean): number {
  return included + (sellsExtras ? Math.max(0, extras) : 0);
}

/**
 * The most extra domains worth buying: one domain per project, so past the plan's projects
 * minus its included domains an extra could never be used (owner, 2026-12-17). Caps both
 * paying for unusable domains and the monthly add-and-remove gap (DECISIONS).
 */
export function maxExtraDomains(limits: { projects: number; customDomains: number }): number {
  return Math.max(0, limits.projects - limits.customDomains);
}

/**
 * Whether a domain may stay connected, the same rule as projects (entitlements.ts
 * isLocked): not when its project is locked, nor past the allowance counting only the
 * older domains that are not paused, so the oldest stay and nothing is deleted.
 */
export function domainFits(input: {
  projectLocked: boolean;
  olderConnected: number;
  allowance: number;
}): boolean {
  return !input.projectLocked && input.olderConnected < input.allowance;
}

/** True when a claim made at `createdAt` and never connected is past CLAIM_DAYS. */
export function claimExpired(createdAt: Date, now: Date): boolean {
  return now.getTime() - createdAt.getTime() > CLAIM_DAYS * 24 * 3600_000;
}
