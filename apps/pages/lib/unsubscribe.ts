import { readUnsubscribe, UNSUBSCRIBE_PATH } from "@papertwig/core/changelog-notice";
import { type HostSite, projectOfHost } from "./host.ts";

// POST /feedback/unsubscribe/confirm (Phase 7 slice 7): a voter stops the project's updates
// (a changelog post shipping their idea; later digests), from the button on the email
// link's page or from their mail client's one-click (the List-Unsubscribe header, RFC
// 8058, which posts from the mail provider's servers: no Origin, no cookies). The voter and
// the VOTER_KEY-signed token are in the query; only that voter of this host's project is
// changed. Confirmation emails for new votes still go.

export type UnsubscribeDeps = {
  site: HostSite;
  voterKey: () => Promise<CryptoKey>;
  /** Marks the voter of the project unsubscribed; false when there is no such voter. */
  unsubscribe: (projectSlug: string, voterId: string) => Promise<boolean>;
};

export async function handleUnsubscribe(
  request: Request,
  deps: UnsubscribeDeps,
): Promise<Response> {
  const host = request.headers.get("host");
  const projectSlug = host ? await projectOfHost(deps.site, host) : null;
  if (!host || !projectSlug) return text(404, "Not found.");
  const query = new URL(request.url).searchParams;
  const voterId = await readUnsubscribe(await deps.voterKey(), query.get("v"), query.get("t"));
  const fromPage = request.headers.get("origin") === `${deps.site.protocol}//${host}`;
  if (!voterId || !(await deps.unsubscribe(projectSlug, voterId))) {
    return fromPage ? back(query, "invalid") : text(404, "This link isn't valid.");
  }
  return fromPage ? back(query, "done") : text(200, "Unsubscribed.");
}

/** To the link's page, saying what happened. */
function back(query: URLSearchParams, status: "done" | "invalid"): Response {
  const next = new URLSearchParams({ v: query.get("v") ?? "", t: query.get("t") ?? "", status });
  return new Response(null, {
    status: 303,
    headers: { location: `${UNSUBSCRIBE_PATH}?${next}`, "cache-control": "no-store" },
  });
}

function text(status: number, body: string): Response {
  return new Response(body, {
    status,
    headers: { "content-type": "text/plain; charset=utf-8", "cache-control": "no-store" },
  });
}
