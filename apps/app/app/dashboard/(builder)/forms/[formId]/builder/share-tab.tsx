"use client";

import { shareLinks } from "@papertwig/core/form-access";
import { buttonVariants } from "@papertwig/ui/components/button";
import { ExternalLinkIcon } from "lucide-react";
import type { ReactNode } from "react";
import { CopyButton } from "../../../../copy-button";
import { Group } from "./controls";
import { SoonBadge } from "./plan-badge";

// The Share tab (builder refresh): the form's link, to copy, open or post. Embedding and a
// QR code arrive with themes.
export function ShareTab({
  url,
  name,
  live,
  status,
}: {
  url: string;
  name: string;
  live: boolean;
  /** Live or draft, the version, and whether the draft has unpublished changes. */
  status: ReactNode;
}) {
  const address = url.replace(/^https?:\/\//, "");
  return (
    <div className="mx-auto grid w-full max-w-2xl content-start gap-4 p-4 md:p-8">
      <h2 className="font-display text-lg font-bold">Share</h2>
      <Group title="Link">
        {status}
        {live ? null : (
          <p className="text-sm text-muted-foreground">
            The link works once you publish. Until then it shows “Page not found”.
          </p>
        )}
        <div className="flex min-w-0 items-center gap-1 rounded-lg border border-input bg-background px-3 py-2">
          <span className="min-w-0 flex-1 truncate font-mono text-sm">{address}</span>
          <CopyButton value={url} label="Copy the form's link" />
        </div>
        <div className="flex flex-wrap gap-2">
          <a
            href={url}
            target="_blank"
            rel="noopener"
            className={buttonVariants({ variant: "outline", size: "sm" })}
          >
            Open the form <ExternalLinkIcon aria-hidden />
            <span className="sr-only">(opens in a new tab)</span>
          </a>
          {live
            ? shareLinks(url, name).map((s) => (
                <a
                  key={s.network}
                  href={s.href}
                  target="_blank"
                  rel="noopener noreferrer"
                  className={buttonVariants({ variant: "ghost", size: "sm" })}
                >
                  Post on {s.network}
                </a>
              ))
            : null}
        </div>
      </Group>
      <Group title="Embed on a site" action={<SoonBadge />}>
        <p className="text-sm text-muted-foreground">
          A snippet to show the form inside your own page arrives with themes.
        </p>
      </Group>
      <Group title="QR code" action={<SoonBadge />}>
        <p className="text-sm text-muted-foreground">
          A printable QR code for the link arrives with themes.
        </p>
      </Group>
    </div>
  );
}
