"use client";

import { DOCS_LINKS } from "@papertwig/core/docs-links";
import { embedSnippets } from "@papertwig/core/embed-snippet";
import { shareLinks } from "@papertwig/core/form-access";
import type { PlanKey } from "@papertwig/core/plans";
import type { QrStyle } from "@papertwig/core/qr-rules";
import { buttonVariants } from "@papertwig/ui/components/button";
import { ExternalLinkIcon } from "lucide-react";
import type { ReactNode } from "react";
import { CopyButton } from "../../../../copy-button";
import { Group } from "./controls";
import { QrCode } from "./qr-designer";

// The Share tab (builder refresh): the form's link, to copy, open or post, and the HTML to
// embed it on a site (Phase 5 slice 1), and its QR code (slice 5). Forms and waitlists alike.
export function ShareTab({
  url,
  openHref,
  name,
  live,
  status,
  embedSites,
  plan,
  qrStyle,
}: {
  url: string;
  /** The app's /open route: the live page, without counting the owner's visit. */
  openHref: string;
  name: string;
  live: boolean;
  /** The draft's allowed sites for embedding; empty means any site. */
  embedSites: readonly string[];
  /** Live or draft, the version, and whether the draft has unpublished changes. */
  status: ReactNode;
  plan: PlanKey;
  qrStyle: QrStyle;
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
            href={openHref}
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
      <Group title="Embed on a site">
        {live ? (
          <Embed url={url} name={name} sites={embedSites} />
        ) : (
          <p className="text-sm text-muted-foreground">
            Publish the form to get the code for your site.
          </p>
        )}
      </Group>
      <Group title="QR code">
        {live ? (
          <QrCode url={url} plan={plan} saved={qrStyle} />
        ) : (
          <p className="text-sm text-muted-foreground">
            Publish the form to get a QR code for its link.
          </p>
        )}
      </Group>
    </div>
  );
}

/** The two snippets, each to copy as it is: the form in the page, or a button that opens it. */
function Embed({ url, name, sites }: { url: string; name: string; sites: readonly string[] }) {
  const { inline, popup } = embedSnippets(url, name);
  return (
    <div className="grid gap-4">
      <p className="text-sm text-muted-foreground">
        Paste one of these into your site's HTML. The form keeps its own height.{" "}
        {sites.length === 0
          ? "Any site can show it."
          : `Only these sites can show it: ${sites.join(", ")}.`}{" "}
        Change this in Settings › Access.{" "}
        <DocsLink href={DOCS_LINKS.embed}>How embedding works</DocsLink>
      </p>
      <Snippet title="In the page" code={inline} />
      <Snippet title="As a button that opens it" code={popup} />
    </div>
  );
}

function Snippet({ title, code }: { title: string; code: string }) {
  return (
    <div className="grid gap-1.5">
      <div className="flex items-center justify-between gap-2">
        <span className="text-sm font-medium">{title}</span>
        <CopyButton value={code} label={`Copy the code: ${title.toLowerCase()}`} />
      </div>
      <pre className="overflow-x-auto rounded-lg border border-input bg-background px-3 py-2 font-mono text-xs leading-relaxed">
        <code>{code}</code>
      </pre>
    </div>
  );
}

/** A link to the customer docs, in a new tab. */
function DocsLink({ href, children }: { href: string; children: ReactNode }) {
  return (
    <a
      href={href}
      target="_blank"
      rel="noopener"
      className="inline-flex items-center gap-1 font-medium text-foreground underline underline-offset-4"
    >
      {children}
      <ExternalLinkIcon aria-hidden className="size-3.5 shrink-0" />
      <span className="sr-only">(opens in a new tab)</span>
    </a>
  );
}
