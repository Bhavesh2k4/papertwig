// Disposable and alias email domains (Phase 4 slice 3): an invitee at one of these does not
// count as a referral. The list is mailchecker's (MIT, about 56,000 domains, ~320 KB
// gzipped), so only the pages Worker's confirm route imports this module; nothing re-exports
// it. Privacy relays (duck.com, simplelogin.com, anonaddy.com) are on the list: each hands
// out unlimited addresses, which is the trick this stops.

import mailchecker from "mailchecker";

const DOMAINS = mailchecker.blacklist();

/** True when the address's domain, or a domain it is under, is on the list. */
export function isDisposableEmail(address: string): boolean {
  let domain = address.slice(address.lastIndexOf("@") + 1).toLowerCase();
  for (;;) {
    if (DOMAINS.has(domain)) return true;
    const dot = domain.indexOf(".");
    if (dot === -1) return false;
    domain = domain.slice(dot + 1);
  }
}
