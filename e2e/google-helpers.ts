import type { BrowserContext } from "@playwright/test";
import { closing } from "../apps/app/lib/visitor-google.ts";
import { sealGoogleTicket } from "../packages/core/src/google-email.ts";
import { importSealKey } from "../packages/core/src/seal.ts";
import { localEnv } from "./sign-in-helpers";

/**
 * Google's window as it is once `email` was chosen there: what the app's callback answers
 * (visitor-google.test.ts tests the exchange with Google), for the page that opened it. Returns
 * the windows' own first addresses, to follow for real.
 */
export async function googleChooses(context: BrowserContext, email: string): Promise<string[]> {
  const key = await importSealKey(localEnv().OUTBOX_KEY ?? "");
  const opened: string[] = [];
  await context.route("**/verify/google?n=*", async (route) => {
    const url = new URL(route.request().url());
    opened.push(url.href);
    const ticket = await sealGoogleTicket(
      key,
      { origin: url.origin, nonce: url.searchParams.get("n") ?? "", email },
      new Date(),
    );
    const page = closing(url.origin, { type: "papertwig:google", ticket });
    await route.fulfill({ contentType: "text/html", body: await page.text() });
  });
  return opened;
}
