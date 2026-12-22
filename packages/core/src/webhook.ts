import { Webhook } from "standardwebhooks";
import { z } from "zod";
import type { FormDefinition } from "./form.ts";
import { answerCell } from "./response-export.ts";
import {
  WEBHOOK_EVENT,
  WEBHOOK_EVENTS,
  WEBHOOK_FORMS_MAX,
  WEBHOOK_URL_MAX,
} from "./webhook-rules.ts";

// Outgoing webhooks (Phase 5 slice 4; ARCHITECTURE.md, Outgoing webhooks): which addresses
// may receive them, the retry schedule, the body and the Standard Webhooks signature.
//
// Private and local addresses are refused twice: here when the owner saves the URL (and
// again before each send), and by the jobs Worker after resolving the host, because a
// public name can point at a private address. Redirects are never followed.

/** Our own sites never receive webhooks: a loop back into the app or the pages. */
const OWN_DOMAINS = ["papertwig.com", "papertwig.link"];

// Special-use names that never mean a public host (RFC 6761, 6762, 8375; .internal).
const LOCAL_SUFFIXES = ["localhost", "local", "internal", "home.arpa", "test", "invalid", "onion"];

const endsWith = (host: string, domain: string) => host === domain || host.endsWith(`.${domain}`);

/**
 * The URL as it will be called, or null when it may not receive webhooks: https on the
 * default port, no user name or password, no fragment, a public-looking host name or a
 * public IP address, at most WEBHOOK_URL_MAX characters.
 */
export function webhookUrl(input: string): URL | null {
  const value = input.trim();
  if (value.length === 0 || value.length > WEBHOOK_URL_MAX) return null;
  let url: URL;
  try {
    url = new URL(value);
  } catch {
    return null;
  }
  if (url.protocol !== "https:" || url.port !== "" || url.username || url.password) return null;
  if (url.href.length > WEBHOOK_URL_MAX) return null; // what is stored and called
  if (url.hash || value.includes("#")) return null;
  // The URL parser has already turned 0x7f.1, 2130706433 and friends into dotted form.
  const host = url.hostname.toLowerCase().replace(/\.$/, "");
  if (host.startsWith("[")) return isPublicAddress(host.slice(1, -1)) ? url : null;
  if (/^[\d.]+$/.test(host)) return isPublicAddress(host) ? url : null;
  if (!host.includes(".")) return null;
  if (LOCAL_SUFFIXES.some((d) => endsWith(host, d))) return null;
  if (OWN_DOMAINS.some((d) => endsWith(host, d))) return null;
  return url;
}

export const WebhookUrlInput = z.object({
  url: z
    .string()
    .max(WEBHOOK_URL_MAX + 100)
    .refine((v) => webhookUrl(v) !== null),
});

export const WebhookIdInput = z.object({ id: z.uuid() });

// Which forms an endpoint receives (Phase 5b): all, or only `formIds`, from the Webhooks
// page; or one form in or out, from that form's settings. Ids of forms outside the
// workspace are dropped by the repository (db webhook-forms.ts).
/** "Choose events" (Phase 7 slice 10; Phase 5b's forms with it): at least one event. */
export const WebhookFormsInput = z.object({
  id: z.uuid(),
  events: z
    .array(z.enum(WEBHOOK_EVENTS))
    .min(1)
    .max(WEBHOOK_EVENTS.length)
    .transform((events) => WEBHOOK_EVENTS.filter((e) => events.includes(e))),
  allForms: z.boolean(),
  formIds: z.array(z.uuid()).max(WEBHOOK_FORMS_MAX),
});
export const WebhookFormInput = z.object({ id: z.uuid(), formId: z.uuid(), on: z.boolean() });

// --- Addresses -------------------------------------------------------------------------

function ipv4(text: string): number[] | null {
  const parts = text.split(".");
  if (parts.length !== 4) return null;
  const bytes = parts.map((p) => (/^\d{1,3}$/.test(p) ? Number(p) : Number.NaN));
  return bytes.every((b) => b >= 0 && b <= 255) ? bytes : null;
}

/** Eight 16-bit groups, or null. Accepts `::` and a dotted IPv4 tail. */
function ipv6(text: string): number[] | null {
  let rest = text.toLowerCase();
  if (rest.includes("%")) return null; // zone ids only exist on local links
  // A dotted IPv4 tail (::ffff:127.0.0.1) stands for the last two groups.
  let tail: number[] = [];
  const dotted = rest.match(/^(.*:)(\d+\.\d+\.\d+\.\d+)$/);
  if (dotted?.[1] && dotted[2]) {
    const v4 = ipv4(dotted[2]);
    if (!v4) return null;
    const [a = 0, b = 0, c = 0, d = 0] = v4;
    tail = [(a << 8) | b, (c << 8) | d];
    rest = `${dotted[1]}0:0`;
  }
  const halves = rest.split("::");
  if (halves.length > 2) return null;
  const group = (s: string) => (s === "" ? [] : s.split(":"));
  const head = group(halves[0] ?? "");
  const back = halves.length === 2 ? group(halves[1] ?? "") : [];
  const known = head.length + back.length;
  if (halves.length === 1 ? known !== 8 : known > 7) return null;
  const words = [...head, ...Array(8 - known).fill("0"), ...back];
  const out: number[] = [];
  for (const w of words) {
    if (!/^[0-9a-f]{1,4}$/.test(w)) return null;
    out.push(Number.parseInt(w, 16));
  }
  if (tail.length === 2) out.splice(6, 2, ...tail);
  return out;
}

// [first byte(s), prefix length] of IPv4 ranges that are not public unicast (RFC 6890).
const V4_BLOCKED: [number[], number][] = [
  [[0], 8], // this network
  [[10], 8], // private
  [[100, 64], 10], // carrier-grade NAT
  [[127], 8], // loopback
  [[169, 254], 16], // link-local, cloud metadata
  [[172, 16], 12], // private
  [[192, 0, 0], 24], // IETF protocol assignments
  [[192, 0, 2], 24], // documentation
  [[192, 88, 99], 24], // 6to4 relay
  [[192, 168], 16], // private
  [[198, 18], 15], // benchmarking
  [[198, 51, 100], 24], // documentation
  [[203, 0, 113], 24], // documentation
  [[224], 4], // multicast
  [[240], 4], // reserved and broadcast
];

function inPrefix(bytes: number[], prefix: number[], bits: number): boolean {
  for (let i = 0; i < Math.ceil(bits / 8); i++) {
    const take = Math.min(8, bits - i * 8);
    const mask = (0xff << (8 - take)) & 0xff;
    if (((bytes[i] ?? 0) & mask) !== ((prefix[i] ?? 0) & mask)) return false;
  }
  return true;
}

/**
 * True for a public unicast address. IPv6 must be global unicast (2000::/3) outside
 * Teredo and IETF assignments (2001::/23), documentation (2001:db8::/32, 3fff::/20) and
 * 6to4 (2002::/16), so mapped (::ffff:a.b.c.d), NAT64, unique-local, link-local and
 * multicast addresses are all refused. Anything unparsable is refused.
 */
export function isPublicAddress(text: string): boolean {
  const v4 = ipv4(text);
  if (v4) return !V4_BLOCKED.some(([prefix, bits]) => inPrefix(v4, prefix, bits));
  const v6 = ipv6(text);
  if (!v6) return false;
  const [a = 0, b = 0] = v6;
  if ((a & 0xe000) !== 0x2000) return false;
  if (a === 0x2001 && b < 0x0200) return false;
  if (a === 0x2001 && b === 0x0db8) return false;
  if (a === 0x2002) return false;
  if ((a & 0xfff0) === 0x3ff0) return false;
  return true;
}

// --- Retries ---------------------------------------------------------------------------

/** Waits after each failed try: 1 min, 5 min, 30 min, 2 h, 8 h; six tries in all. */
export const WEBHOOK_RETRY_DELAYS_MS = [
  60_000,
  5 * 60_000,
  30 * 60_000,
  2 * 3600_000,
  8 * 3600_000,
] as const;
export const WEBHOOK_MAX_ATTEMPTS = WEBHOOK_RETRY_DELAYS_MS.length + 1;

/** When to try again after `attempts` failed tries; null when that was the last. */
export function nextWebhookAttempt(attempts: number, now: Date): Date | null {
  const wait = WEBHOOK_RETRY_DELAYS_MS[attempts - 1];
  return wait === undefined ? null : new Date(now.getTime() + wait);
}

/** How long one send may take before it counts as a timeout. */
export const WEBHOOK_TIMEOUT_MS = 10_000;

// --- Secrets and signatures ------------------------------------------------------------

/** What a stored secret is sealed for (core seal.ts), so it cannot move to another endpoint. */
export function webhookSecretAad(endpointId: string): string {
  return `webhook_endpoint:${endpointId}`;
}

/** A new signing secret in the Standard Webhooks format: `whsec_` and 32 random bytes. */
export function newWebhookSecret(): string {
  const bytes = crypto.getRandomValues(new Uint8Array(32));
  let binary = "";
  for (const byte of bytes) binary += String.fromCharCode(byte);
  return `whsec_${btoa(binary)}`;
}

export const WebhookSecret = z.string().regex(/^whsec_[A-Za-z0-9+/]{43}=$/);

/** The Standard Webhooks headers for one send of `body`. */
export function webhookHeaders(
  secret: string,
  id: string,
  sentAt: Date,
  body: string,
): Record<string, string> {
  return {
    "webhook-id": id,
    "webhook-timestamp": String(Math.floor(sentAt.getTime() / 1000)),
    "webhook-signature": new Webhook(secret).sign(id, sentAt, body),
  };
}

// --- Body ------------------------------------------------------------------------------

export type WebhookResponse = {
  id: string;
  createdAt: Date;
  formId: string;
  formName: string;
  definition: FormDefinition;
  answers: Record<string, unknown>;
  hidden: Record<string, unknown>;
  files: { id: string; name: string; size: number; contentType: string }[];
};

/**
 * The JSON body for a new response: one entry per question of the version it answered
 * (`value` as stored, null when unanswered; `text` as the dashboard shows it), its hidden
 * fields and its files' names. Files are never linked: their links are the dashboard's.
 */
export function webhookBody(r: WebhookResponse): string {
  const names = new Map(r.files.map((f) => [f.id, f.name]));
  return JSON.stringify({
    type: WEBHOOK_EVENT,
    timestamp: r.createdAt.toISOString(),
    data: {
      form: { id: r.formId, name: r.formName },
      response: {
        id: r.id,
        createdAt: r.createdAt.toISOString(),
        answers: r.definition.questions.map((q) => ({
          id: q.id,
          label: q.label,
          type: q.type,
          value: r.answers[q.id] ?? null,
          text: answerCell(q, r.answers[q.id], names),
        })),
        hidden: r.hidden,
        files: r.files,
      },
    },
  });
}
