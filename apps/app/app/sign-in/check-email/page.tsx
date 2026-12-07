import { buttonVariants } from "@papertwig/ui/components/button";
import type { Metadata } from "next";
import Link from "next/link";
import { MAGIC_LINK_ADDRESS_LIMIT, MAGIC_LINK_MINUTES } from "@/lib/auth.ts";
import { StatusPanel } from "../../status-panel";

export const metadata: Metadata = { title: "Check your email" };

// The address is not shown: putting it in the URL would write it to request logs.
export default function CheckEmailPage() {
  return (
    <main>
      <StatusPanel
        title="Check your email"
        actions={
          <Link href="/sign-in" className={buttonVariants({ variant: "outline" })}>
            Use a different email
          </Link>
        }
      >
        <p>We sent you a sign-in link.</p>
        <p>
          It works once and expires in {MAGIC_LINK_MINUTES} minutes. Check spam if it is not there.
        </p>
        <p>
          We send at most {MAGIC_LINK_ADDRESS_LIMIT.max} links to one address every{" "}
          {MAGIC_LINK_ADDRESS_LIMIT.windowMinutes} minutes.
        </p>
      </StatusPanel>
    </main>
  );
}
