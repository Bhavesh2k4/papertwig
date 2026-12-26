import { type HostSite, projectOfHost } from "./host.ts";

// Unsubscribing from a project's emails: POST /feedback/unsubscribe/confirm (Phase 7 slice 7),
// a voter from its updates; and /testimonial/unsubscribe/confirm (Phase 10), a customer from
// its invites. From the button on the email
// link's page or from their mail client's one-click (the List-Unsubscribe header, RFC
// 8058, which posts from the mail provider's servers: no Origin, no cookies). Who it is and
// the VOTER_KEY-signed token are in the query; only that one of this host's project is
// changed. Confirmation emails for new votes still go.

export type UnsubscribeDeps = {
  site: HostSite;
  /** The page the email's link opens, which says what happened. */
  page: string;
  /** Who the link names, when we signed it; null otherwise. */
  read: (query: URLSearchParams) => Promise<string | null>;
  /** Marks them unsubscribed on the project; false when it has no such one. */
  unsubscribe: (projectSlug: string, id: string) => Promise<boolean>;
};

export async function handleUnsubscribe(
  request: Request,
  deps: UnsubscribeDeps,
): Promise<Response> {
  const host = request.headers.get("host");
  const projectSlug = host ? await projectOfHost(deps.site, host) : null;
  if (!host || !projectSlug) return text(404, "Not found.");
  const query = new URL(request.url).searchParams;
  const id = await deps.read(query);
  const fromPage = request.headers.get("origin") === `${deps.site.protocol}//${host}`;
  if (!id || !(await deps.unsubscribe(projectSlug, id))) {
    return fromPage ? back(deps.page, query, "invalid") : text(404, "This link isn't valid.");
  }
  return fromPage ? back(deps.page, query, "done") : text(200, "Unsubscribed.");
}

/** To the link's page, saying what happened. */
function back(page: string, query: URLSearchParams, status: "done" | "invalid"): Response {
  const next = new URLSearchParams(query);
  next.set("status", status);
  return new Response(null, {
    status: 303,
    headers: { location: `${page}?${next}`, "cache-control": "no-store" },
  });
}

function text(status: number, body: string): Response {
  return new Response(body, {
    status,
    headers: { "content-type": "text/plain; charset=utf-8", "cache-control": "no-store" },
  });
}
