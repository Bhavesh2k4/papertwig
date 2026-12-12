// "Only business emails" on an email question (builder refresh, DECISIONS 2026-12-12):
// refuses addresses at the big free mail providers. No Zod import, so the renderer and the
// server share it. The list is ours and short on purpose: the well-known consumer
// providers and their common country domains. A miss lets an address through; it never
// refuses a company's own domain.

const FREE_MAIL = new Set([
  "aol.com",
  "gmail.com",
  "googlemail.com",
  "gmx.com",
  "gmx.de",
  "gmx.net",
  "hotmail.co.uk",
  "hotmail.com",
  "hotmail.de",
  "hotmail.fr",
  "hotmail.it",
  "icloud.com",
  "live.co.uk",
  "live.com",
  "mac.com",
  "mail.com",
  "mail.ru",
  "me.com",
  "msn.com",
  "outlook.com",
  "outlook.de",
  "outlook.fr",
  "pm.me",
  "proton.me",
  "protonmail.com",
  "qq.com",
  "rediffmail.com",
  "163.com",
  "126.com",
  "web.de",
  "yahoo.co.in",
  "yahoo.co.jp",
  "yahoo.co.uk",
  "yahoo.com",
  "yahoo.de",
  "yahoo.fr",
  "yandex.com",
  "yandex.ru",
  "ymail.com",
  "zoho.com",
]);

export const BUSINESS_EMAIL_MESSAGE = "Use your work email address.";

/** True unless the address is at a free mail provider. Expects a valid address. */
export function isBusinessEmail(address: string): boolean {
  const domain = address.slice(address.lastIndexOf("@") + 1).toLowerCase();
  return !FREE_MAIL.has(domain);
}
