import { log } from "./log.ts";
import { cfRay } from "./request-id.ts";

// Body of each app's `onRequestError` (instrumentation.ts). It logs only what helps find
// the failure without leaking content: the request ID, method, the route pattern (not
// the path, whose query string may hold tokens), the error's class name and the digest
// shown on the error page. Never the message or stack, which can hold user data.
// vinext passes the raw incoming headers here, not the ones proxy.ts sets, so the ID is
// read from `cf-ray` (the same value proxy.ts returns on Cloudflare). A client's own
// `x-request-id` is never logged. Locally there is no `cf-ray`, so no ID.
type RequestInfo = Readonly<{
  method: string;
  headers: Record<string, string | string[] | undefined>;
}>;
type ErrorContext = Readonly<{ routePath: string; routeType: string }>;

export function logRequestError(error: unknown, request: RequestInfo, context: ErrorContext) {
  log.error("request.error", {
    requestId: cfRay(request.headers["cf-ray"]),
    method: request.method,
    route: context.routePath,
    routeType: context.routeType,
    error: error instanceof Error ? error.name : typeof error,
    digest: digestOf(error),
  });
}

function digestOf(error: unknown): string | undefined {
  if (typeof error !== "object" || error === null || !("digest" in error)) return undefined;
  return typeof error.digest === "string" ? error.digest : undefined;
}
