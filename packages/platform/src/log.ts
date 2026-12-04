// Structured logs: one JSON object per line, which Workers Logs indexes field by field.
// Values are limited to primitives and short strings so a whole object (a request body,
// a user row) cannot be logged by accident. Keys that look sensitive are redacted as a
// second line of defence; the first is to never pass such values (AGENTS.md).
export type LogLevel = "info" | "warn" | "error";
export type LogFields = Record<string, string | number | boolean | undefined>;

const MAX_STRING = 200;
const SENSITIVE_KEY = /email|token|secret|password|cookie|authorization|answer/i;

export function formatLog(level: LogLevel, event: string, fields: LogFields = {}): string {
  const line: Record<string, string | number | boolean> = { level, event };
  for (const [key, value] of Object.entries(fields)) {
    if (value === undefined || key === "level" || key === "event") continue;
    if (SENSITIVE_KEY.test(key)) line[key] = "[redacted]";
    else if (typeof value === "string" && value.length > MAX_STRING) {
      line[key] = `${value.slice(0, MAX_STRING)}…`;
    } else line[key] = value;
  }
  return JSON.stringify(line);
}

export const log = {
  info: (event: string, fields?: LogFields) => console.log(formatLog("info", event, fields)),
  warn: (event: string, fields?: LogFields) => console.warn(formatLog("warn", event, fields)),
  error: (event: string, fields?: LogFields) => console.error(formatLog("error", event, fields)),
};
