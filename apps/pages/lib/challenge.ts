import { parseHostname } from "@papertwig/core/custom-domain";
import { projectFromHost } from "@papertwig/core/pages-url";
import type { HostSite } from "./host.ts";

// Turnstile on a custom domain (Phase 6 slice 6; DECISIONS 2026-12-16). Our Turnstile
// widget covers papertwig.link and its subdomains, and Cloudflare's free plan allows only
// 10 hostnames per widget, so a form on forms.example.com does not run the widget itself:
// it frames `/api/challenge?parent=forms.example.com` from the project's own pages host,
// which runs the widget and posts each token to the parent page. The token's host is then
// the project's pages host, which is what submit checks (lib/submit.ts).
//
// Only the project's own listed custom domain may frame it (proxy.ts sets frame-ancestors
// from the same check), and the token goes only to that origin.

export const CHALLENGE_PATH = "/api/challenge";
export const TOKEN_MESSAGE = "papertwig:turnstile";
export const RESET_MESSAGE = "papertwig:turnstile-reset";

/**
 * The custom domain that may frame this host's challenge: `parent` when it is listed for
 * the same project as the request's pages host; null otherwise.
 */
export async function challengeParent(
  site: HostSite,
  host: string | null,
  parent: string | null,
): Promise<string | null> {
  const project = host ? projectFromHost(site, host) : null;
  if (!project || !parent || !site.customHost) return null;
  const name = parseHostname(parent);
  if (!name.ok || name.hostname !== parent) return null;
  return (await site.customHost(parent)) === project ? parent : null;
}

/** The frame's address on the project's pages host, for a form on `customHost`. */
export function challengeUrl(
  pagesOrigin: string,
  customHost: string,
  embedForm: string | null,
): string {
  const q = new URLSearchParams({ parent: customHost });
  if (embedForm) q.set("embed", embedForm);
  return `${pagesOrigin}${CHALLENGE_PATH}?${q}`;
}

// A value inside an inline script: JSON with `<` escaped, so no `</script>` can close it.
const inScript = (v: string) => JSON.stringify(v).replaceAll("<", "\\u003c");

/** The frame's page: the widget, its tokens to the parent, and resets from it. */
export function challengeHtml(siteKey: string, parentOrigin: string): string {
  return `<!doctype html>
<html lang="en"><head><meta charset="utf-8"><meta name="viewport" content="width=device-width">
<meta name="robots" content="noindex"><title>Security check</title>
<style>html,body{margin:0;background:transparent;overflow:hidden}</style></head>
<body><div id="box"></div>
<script>
(function () {
  var parentOrigin = ${inScript(parentOrigin)};
  var siteKey = ${inScript(siteKey)};
  var id;
  function send(token) {
    window.parent.postMessage({ type: ${inScript(TOKEN_MESSAGE)}, token: token }, parentOrigin);
  }
  window.onTurnstileLoad = function () {
    id = window.turnstile.render("#box", {
      sitekey: siteKey,
      callback: function (t) { send(t); },
      "expired-callback": function () { send(null); },
      "error-callback": function () { send(null); }
    });
  };
  window.addEventListener("message", function (e) {
    if (e.origin !== parentOrigin || e.source !== window.parent) return;
    if (!e.data || e.data.type !== ${inScript(RESET_MESSAGE)} || id === undefined) return;
    send(null);
    window.turnstile.reset(id);
  });
  var s = document.createElement("script");
  s.src = "https://challenges.cloudflare.com/turnstile/v0/api.js?render=explicit&onload=onTurnstileLoad";
  s.async = true;
  document.head.appendChild(s);
})();
</script></body></html>`;
}
