"use client";

import { Button, buttonVariants } from "@papertwig/ui/components/button";
import { useRouter } from "next/navigation";
import { useTransition } from "react";
import { StatusPanel } from "./status-panel";

// Body of every error page. Never shows the error's message or stack: only the digest,
// an opaque reference that matches the server log line.
export function ErrorContent({
  error,
  reset,
  level,
}: {
  error: Error & { digest?: string };
  reset: () => void;
  /** 2 when the page's h1 is elsewhere (the dashboard's top bar). */
  level?: 1 | 2;
}) {
  const router = useRouter();
  const [pending, startTransition] = useTransition();

  return (
    <StatusPanel
      title="Something went wrong"
      {...(level ? { level } : {})}
      actions={
        <>
          <Button
            disabled={pending}
            onClick={() =>
              startTransition(() => {
                router.refresh();
                reset();
              })
            }
          >
            Try again
          </Button>
          {/* A plain link, so it works even if client navigation is what broke. */}
          <a href="/" className={buttonVariants({ variant: "outline" })}>
            Go to the home page
          </a>
        </>
      }
    >
      <p>We could not show this page. Try again in a moment.</p>
      {error.digest ? <p className="font-mono text-xs">Reference: {error.digest}</p> : null}
    </StatusPanel>
  );
}
