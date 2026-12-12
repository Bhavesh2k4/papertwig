import { cookieHeader, unlockCookie } from "@papertwig/core/form-access";
import { PASSWORD_MAX, unlockToken, verifyPassword } from "@papertwig/core/form-password";
import { type PagesSite, projectFromHost } from "@papertwig/core/pages-url";
import { FORM_SLUG_MAX, SLUG_PATTERN } from "@papertwig/core/project-rules";
import { readCapped } from "@papertwig/core/upload";
import type { LiveForm } from "@papertwig/db/public-form";

// POST /unlock?form=<slug>: a visitor types a form's password (builder refresh, DECISIONS
// 2026-12-12). A plain HTML form posts here, so it works before any script loads. A right
// password sets an HttpOnly cookie for this form; either way the visitor goes back to the
// form's page on this host, with the link's other values kept. The password is never
// logged or echoed.

export type UnlockDeps = {
  site: PagesSite;
  /** False when this visitor has tried too many times in the last minute. */
  allow: (key: string) => Promise<boolean>;
  findLive: (projectSlug: string, formSlug: string) => Promise<LiveForm | null>;
};

const BODY_BYTES = 2_048;

const notFound = () =>
  new Response("Form not found.", {
    status: 404,
    headers: { "content-type": "text/plain; charset=utf-8", "cache-control": "no-store" },
  });

export async function handleUnlock(request: Request, deps: UnlockDeps): Promise<Response> {
  const host = request.headers.get("host");
  const projectSlug = host ? projectFromHost(deps.site, host) : null;
  const formSlug = new URL(request.url).searchParams.get("form") ?? "";
  if (!host || !projectSlug || formSlug.length > FORM_SLUG_MAX || !SLUG_PATTERN.test(formSlug)) {
    return notFound();
  }
  // Browsers send Origin on a form POST; another site cannot post a guess through a visitor.
  if (request.headers.get("origin") !== `${deps.site.protocol}//${host}`) return notFound();

  const body = await readCapped(request.body, BODY_BYTES).catch(() => null);
  const fields =
    body && body !== "too_big" ? new URLSearchParams(new TextDecoder().decode(body)) : null;
  const back = keptQuery(fields?.get("back") ?? "");
  const to = (failed: boolean) => {
    if (failed) back.set("unlock", "failed");
    const query = back.toString();
    return `/${formSlug}${query ? `?${query}` : ""}`;
  };

  const ip = request.headers.get("cf-connecting-ip");
  if (!(await deps.allow(`unlock:${ip ?? "local"}`))) return redirect(to(true));

  const live = await deps.findLive(projectSlug, formSlug);
  if (!live) return notFound();
  if (live.passwordHash === null) return redirect(to(false));

  const password = fields?.get("password") ?? "";
  if (password.length === 0 || password.length > PASSWORD_MAX) return redirect(to(true));
  if (!(await verifyPassword(password, live.passwordHash))) return redirect(to(true));

  const res = redirect(to(false));
  const token = await unlockToken(live.passwordHash, live.formId);
  res.headers.append(
    "set-cookie",
    cookieHeader(unlockCookie(live.formId), token, deps.site.protocol === "https:"),
  );
  return res;
}

/** The page's own query, without an earlier failure marker; at most 2 KB of it. */
function keptQuery(raw: string): URLSearchParams {
  const query = new URLSearchParams(raw.slice(0, BODY_BYTES));
  query.delete("unlock");
  return query;
}

const redirect = (location: string) =>
  new Response(null, { status: 303, headers: { location, "cache-control": "no-store" } });
