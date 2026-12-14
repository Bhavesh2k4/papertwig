// What the sign-in page says about an address while it is typed (Phase 5b, sign-in
// restyle). No Zod import, so the browser bundle stays small. The server still checks the
// address with SignInInput; these only help before the form is sent.

export type EmailProblem = "empty" | "at" | "incomplete" | "long";

export const EMAIL_PROBLEMS: Record<EmailProblem, string> = {
  empty: "Enter your email to continue.",
  at: "Add an “@”, like papertwig@gmail.com.",
  incomplete: "That address looks incomplete. Check for typos.",
  long: "Use 254 characters or fewer.",
};

const SHAPE = /^[^\s@]+@[^\s@]+\.[^\s@.]{2,}$/;

/** Why `value` is not yet an address worth sending, or null when it looks fine. */
export function emailProblem(value: string): EmailProblem | null {
  const v = value.trim();
  if (v === "") return "empty";
  if (v.length > 254) return "long";
  if (!v.includes("@")) return "at";
  if (!SHAPE.test(v)) return "incomplete";
  return null;
}

// Common misspellings of the big mail domains. A fixed list, so a company's own domain is
// never "corrected".
const DOMAIN_FIXES: Record<string, string> = {
  "gmial.com": "gmail.com",
  "gmai.com": "gmail.com",
  "gamil.com": "gmail.com",
  "gnail.com": "gmail.com",
  "gmaill.com": "gmail.com",
  "gmal.com": "gmail.com",
  "gmail.co": "gmail.com",
  "gmail.con": "gmail.com",
  "gmail.cm": "gmail.com",
  "gmail.om": "gmail.com",
  "hotmial.com": "hotmail.com",
  "hotmai.com": "hotmail.com",
  "hotmal.com": "hotmail.com",
  "hotmail.con": "hotmail.com",
  "outlok.com": "outlook.com",
  "outloo.com": "outlook.com",
  "outlook.co": "outlook.com",
  "outlook.con": "outlook.com",
  "yaho.com": "yahoo.com",
  "yahooo.com": "yahoo.com",
  "yahoo.con": "yahoo.com",
  "icloud.co": "icloud.com",
  "icloud.con": "icloud.com",
  "iclod.com": "icloud.com",
};

/** The address with a misspelt common domain fixed, or null when there is nothing to fix. */
export function suggestEmail(value: string): string | null {
  const v = value.trim();
  const at = v.lastIndexOf("@");
  if (at < 1) return null;
  const fix = DOMAIN_FIXES[v.slice(at + 1).toLowerCase()];
  return fix ? `${v.slice(0, at + 1)}${fix}` : null;
}
