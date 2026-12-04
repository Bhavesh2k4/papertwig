import { buttonVariants } from "@papertwig/ui/components/button";
import type { Metadata } from "next";
import Link from "next/link";
import { StatusPanel } from "./status-panel";

export const metadata: Metadata = { title: "Page not found" };

export default function NotFound() {
  return (
    <main>
      <StatusPanel
        title="Page not found"
        actions={
          // A link styled as a button: Base UI's Button would give it role="button".
          <Link href="/" className={buttonVariants()}>
            Go to the home page
          </Link>
        }
      >
        <p>The link may be old, or the page may have moved.</p>
      </StatusPanel>
    </main>
  );
}
