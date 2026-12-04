// Request IDs. On Cloudflare the edge sets `cf-ray` on every request, so using it as the
// request ID ties our log lines to the Workers Logs entry for the same request. A Worker
// receives 16 hex digits only (seen on preview); the response header adds the data
// centre (`-MRS`), so the suffix is allowed too. Anything else, including a client's own
// `x-request-id`, is ignored: locally there is no `cf-ray`, so a random UUID is used.
export const REQUEST_ID_HEADER = "x-request-id";

const CF_RAY = /^[0-9a-f]{16}(-[A-Z]{3,4})?$/;

// The request's `cf-ray` if it is well formed, else undefined.
export function cfRay(value: string | string[] | null | undefined): string | undefined {
  return typeof value === "string" && CF_RAY.test(value) ? value : undefined;
}

export function requestId(headers: Headers): string {
  return cfRay(headers.get("cf-ray")) ?? crypto.randomUUID();
}
