"use client";

import Link from "next/link";
import { useEffect, useState } from "react";
import { LAST_EMAIL_KEY } from "../submit-button";

const link =
  "text-sm font-semibold underline decoration-[1.5px] underline-offset-4 outline-none focus-visible:ring-2 focus-visible:ring-ring focus-visible:ring-offset-3 focus-visible:ring-offset-background";

// "Send it again" posts the address this tab sent last (sessionStorage); without it
// (another tab, storage off, no JavaScript) it goes back to the sign-in form.
export function SendAgain() {
  const [email, setEmail] = useState<string | null>(null);
  useEffect(() => {
    try {
      setEmail(sessionStorage.getItem(LAST_EMAIL_KEY));
    } catch {
      setEmail(null);
    }
  }, []);
  return (
    <div className="mt-7 flex flex-wrap gap-6 max-sm:flex-col max-sm:gap-3">
      {email ? (
        <form method="post" action="/sign-in/email">
          <input type="hidden" name="email" value={email} />
          <button type="submit" className={`${link} cursor-pointer`}>
            Send it again
          </button>
        </form>
      ) : (
        <Link href="/sign-in" className={link}>
          Send it again
        </Link>
      )}
      <Link href="/sign-in" className={`${link} text-muted-foreground`}>
        Use a different email
      </Link>
    </div>
  );
}
