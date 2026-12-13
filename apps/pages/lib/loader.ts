// The embed loader's two addresses (Phase 5 slice 1; ARCHITECTURE, Cloudflare notes).
// Customers include the stable `/w.js`: a few bytes, cached five minutes, that load the
// current build at `/w/<hash>.js`, cached for a year because its name changes with its
// content. Rolling back the pages Worker brings back the old pointer and the old file, so
// a rollback reaches every host page within five minutes. The stub builds the address from
// its own script tag, never from the request, and any fault in it stays inside it.

const JS = "text/javascript; charset=utf-8";

export function loaderStub(file: string): string {
  const src = JSON.stringify(`/w/${file}`);
  return `(function(){try{var d=document,c=d.currentScript,s=d.createElement("script");s.src=new URL(${src},c.src).href;s.async=true;(d.head||d.documentElement).appendChild(s)}catch(e){}})();\n`;
}

/** GET /w.js */
export function stubResponse(file: string): Response {
  return new Response(loaderStub(file), {
    headers: { "content-type": JS, "cache-control": "public, max-age=300" },
  });
}

/** GET /w/<name>: the current build under its own name; any other name is gone. */
export function bundleResponse(name: string, current: { file: string; code: string }): Response {
  if (name !== current.file) {
    return new Response("Not found", {
      status: 404,
      headers: { "content-type": "text/plain; charset=utf-8", "cache-control": "no-store" },
    });
  }
  return new Response(current.code, {
    headers: { "content-type": JS, "cache-control": "public, max-age=31536000, immutable" },
  });
}
