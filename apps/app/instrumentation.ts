import { logRequestError } from "@papertwig/platform/request-error";

// Unhandled request errors become one structured log line (see logRequestError).
export const onRequestError = logRequestError;
