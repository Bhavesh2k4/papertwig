"use client";

import { Button, buttonVariants } from "@papertwig/ui/components/button";
import { Input } from "@papertwig/ui/components/input";
import { ShareMark } from "@papertwig/ui/share-mark";
import { useEffect, useId, useState } from "react";

// The person's own link on their status page (Phase 4 slice 5): the address to copy, the
// phone's own share sheet where the browser has one, and plain links to share networks
// (no scripts from them). The links are made on the server (core statusShareLinks).

type Props = {
  url: string;
  text: string;
  links: { network: string; href: string }[];
};

export function SharePanel({ url, text, links }: Props) {
  const id = useId();
  const [copied, setCopied] = useState<"yes" | "failed" | null>(null);
  const [canShare, setCanShare] = useState(false);
  useEffect(() => setCanShare(typeof navigator.share === "function"), []);
  useEffect(() => {
    if (copied !== "yes") return;
    const t = setTimeout(() => setCopied(null), 2000);
    return () => clearTimeout(t);
  }, [copied]);

  const copy = async () => {
    try {
      await navigator.clipboard.writeText(url);
      setCopied("yes");
    } catch {
      // No clipboard access (an older browser, or refused): select it to copy by hand.
      document.getElementById(id)?.focus();
      setCopied("failed");
    }
  };

  return (
    <div className="grid gap-4">
      <div className="grid gap-2">
        <label htmlFor={id} className="text-sm font-medium">
          Your link
        </label>
        <div className="flex flex-wrap gap-2">
          <Input
            id={id}
            readOnly
            value={url}
            onFocus={(e) => e.currentTarget.select()}
            className="h-12 min-w-0 flex-1 basis-60 font-mono"
          />
          <Button type="button" size="lg" onClick={copy}>
            {copied === "yes" ? "Copied" : "Copy link"}
          </Button>
        </div>
        <p role="status" className="text-sm text-muted-foreground">
          {copied === "yes"
            ? "Link copied."
            : copied === "failed"
              ? "Couldn't copy. The link is selected: copy it yourself."
              : ""}
        </p>
      </div>
      <nav aria-label="Share your link" className="flex flex-wrap gap-2">
        {canShare ? (
          <Button
            type="button"
            variant="outline"
            size="lg"
            onClick={() => {
              // Closing the share sheet rejects; nothing to tell the person.
              navigator.share({ title: text, text, url }).catch(() => undefined);
            }}
          >
            Share…
          </Button>
        ) : null}
        {links.map((l) =>
          l.network === "Email" ? (
            <a
              key={l.network}
              href={l.href}
              aria-label="Share by email"
              className={buttonVariants({ variant: "outline", size: "lg" })}
            >
              <ShareMark network="Email" />
            </a>
          ) : (
            <a
              key={l.network}
              href={l.href}
              target="_blank"
              aria-label={`Share on ${l.network} (opens in a new tab)`}
              rel="noopener noreferrer"
              className={buttonVariants({ variant: "outline", size: "lg" })}
            >
              <ShareMark network={l.network} />
            </a>
          ),
        )}
      </nav>
    </div>
  );
}
