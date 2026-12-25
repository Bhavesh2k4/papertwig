"use client";

import type { FormDefinition } from "@papertwig/core";
import { DOCS_LINKS } from "@papertwig/core/docs-links";
import { embedSnippets } from "@papertwig/core/embed-snippet";
import { settingsOf } from "@papertwig/core/form-access";
import type { FormKind } from "@papertwig/core/form-templates";
import type { PlanKey } from "@papertwig/core/plans";
import type { QrStyle } from "@papertwig/core/qr-rules";
import { statusShareLinks } from "@papertwig/core/waitlist-status";
import { buttonVariants } from "@papertwig/ui/components/button";
import { Confetti } from "@papertwig/ui/confetti";
import { cn } from "@papertwig/ui/lib/utils";
import { ShareMark } from "@papertwig/ui/share-mark";
import { CheckIcon, ExternalLinkIcon } from "lucide-react";
import { type ReactNode, useState } from "react";
import { CopyWords } from "../../../../copy-button";
import type { Edit } from "./builder";
import { HelpTip } from "./controls";
import { LinkPreview } from "./link-preview";
import type { JustPublished } from "./publish";
import { QrPanel, useQr } from "./qr-designer";
import { fieldLook } from "./setting-row";

type Section = "link" | "embed" | "qr";
const SECTIONS: readonly { key: Section; label: string }[] = [
  { key: "link", label: "Link" },
  { key: "embed", label: "Embed" },
  { key: "qr", label: "QR code" },
];

const box = "overflow-hidden rounded-sm border border-border bg-card";

// The Share tab, in Settings' own look (owner's picks, 2026-12-25): the form's link to copy, open
// or send and what it shows there, the HTML to embed it on a site (Phase 5 slice 1), and its QR code (slice 5). Forms and
// waitlists alike.
export function ShareTab({
  url,
  openHref,
  name,
  live,
  kind,
  closed,
  justPublished,
  status,
  draft,
  edit,
  plan,
  qrStyle,
}: {
  url: string;
  /** The app's /open route: the live page, without counting the owner's visit. */
  openHref: string;
  name: string;
  live: boolean;
  kind: FormKind;
  /** Published, but takes no responses now. */
  closed: boolean;
  justPublished: JustPublished;
  /** The live version, and whether the draft has unpublished changes. */
  status: ReactNode;
  draft: FormDefinition;
  edit: Edit;
  plan: PlanKey;
  qrStyle: QrStyle;
}) {
  const [section, setSection] = useState<Section>("link");
  // Here, so a design being made is still there after a look at another section.
  const qr = useQr(url, qrStyle);
  return (
    <div className="flex h-full min-h-0 max-md:flex-col">
      <nav
        aria-label="Share"
        className="flex shrink-0 border-border max-md:overflow-x-auto max-md:border-b md:w-[216px] md:flex-col md:border-r"
      >
        {SECTIONS.map((s) => (
          <button
            key={s.key}
            type="button"
            onClick={() => setSection(s.key)}
            aria-current={s.key === section ? "true" : undefined}
            className={cn(
              "h-11 shrink-0 border-border px-4 text-left text-[0.8125rem] whitespace-nowrap text-muted-foreground outline-none hover:bg-card hover:text-foreground focus-visible:ring-2 focus-visible:ring-ring focus-visible:ring-inset max-md:border-r md:border-b md:px-5",
              // The open one covers the line beside it.
              s.key === section &&
                "bg-card font-semibold text-foreground md:shadow-[1px_0_0_var(--card)]",
            )}
          >
            {s.label}
          </button>
        ))}
      </nav>
      <div className="@container min-w-0 flex-1 overflow-y-auto">
        <section
          aria-label={SECTIONS.find((s) => s.key === section)?.label}
          className="grid max-w-[1040px] grid-cols-[minmax(0,1fr)] content-start gap-4 px-10 pt-7 pb-16 max-md:px-4 max-md:pt-5"
        >
          {justPublished ? (
            <Published first={justPublished === "first"} kind={kind} closed={closed} />
          ) : null}
          {justPublished === "first" && !closed ? <Confetti /> : null}
          {section === "link" ? (
            <>
              <div className={box}>
                <Row name="Link">
                  <div className="flex flex-wrap items-center gap-2">
                    <span className={cn(fieldLook, "flex min-w-0 flex-[1_1_14rem] items-center")}>
                      <span className="truncate">{url.replace(/^https?:\/\//, "")}</span>
                    </span>
                    <CopyWords value={url} label="Copy the form's link" main>
                      Copy link
                    </CopyWords>
                    <Out href={openHref} label="Open the form (opens in a new tab)">
                      Open <ExternalLinkIcon aria-hidden />
                    </Out>
                  </div>
                </Row>
                {live ? (
                  <Row name="Send with">
                    <div className="flex flex-wrap items-center gap-2 @3xl:min-h-9">
                      {statusShareLinks(url, name).map((s) => (
                        <Out key={s.network} href={s.href} label={`Send with ${s.network}`}>
                          <ShareMark network={s.network} />
                        </Out>
                      ))}
                    </div>
                  </Row>
                ) : null}
              </div>
              {live ? (
                status
              ) : (
                <p className="text-xs text-subtle-foreground">
                  The link works once you publish. Until then it shows “Page not found”.
                </p>
              )}
              <LinkPreview name={name} draft={draft} edit={edit} plan={plan} url={url} />
              <p className="text-xs text-subtle-foreground">
                The link preview changes when you publish.
              </p>
            </>
          ) : !live ? (
            <p className={cn(box, "px-5 py-4 text-sm")}>
              {section === "embed"
                ? "Publish the form to get the code for your site."
                : "Publish the form to get a QR code for its link."}
            </p>
          ) : section === "embed" ? (
            <Embed url={url} name={name} sites={settingsOf(draft).embedSites} />
          ) : (
            <QrPanel qr={qr} />
          )}
        </section>
      </div>
    </div>
  );
}

/** What a publish leads to: it worked, and here is where to send it from. */
function Published({ first, kind, closed }: { first: boolean; kind: FormKind; closed: boolean }) {
  const what = kind === "waitlist" ? "waitlist" : "form";
  return (
    <div
      role="status"
      className="flex items-center gap-4 rounded-sm border border-border bg-card px-5 py-5 motion-safe:animate-in motion-safe:fade-in-0 motion-safe:slide-in-from-bottom-2"
    >
      <span className="grid size-11 shrink-0 place-items-center rounded-sm bg-success-soft text-success">
        <CheckIcon aria-hidden className="size-5" />
      </span>
      <div className="grid gap-0.5">
        <h2 className="font-heading text-xl leading-tight font-[750] tracking-[-0.03em]">
          {closed
            ? "Published, but closed"
            : first
              ? `Your ${what} is live`
              : "Your changes are live"}
        </h2>
        <p className="text-sm text-muted-foreground">
          {closed
            ? "It takes no responses now. Open it again in Settings › Access."
            : first
              ? "Copy the link, or add it to your site."
              : "Anyone who opens the link sees them now."}
        </p>
      </div>
    </div>
  );
}

/** The two snippets, each to copy as it is: the form in the page, or a button that opens it. */
function Embed({ url, name, sites }: { url: string; name: string; sites: readonly string[] }) {
  const { inline, popup } = embedSnippets(url, name);
  return (
    <div className={box}>
      <Row
        name={
          <>
            In the page
            <HelpTip label="embedding">
              Paste it into your site's HTML. The form keeps its own height.{" "}
              {sites.length === 0 ? "Any site can show it." : `Only on ${sites.join(", ")}.`} Change
              this in Settings › Access.
            </HelpTip>
          </>
        }
      >
        <Snippet code={inline} label="Copy the code: in the page">
          <a
            href={DOCS_LINKS.embed}
            target="_blank"
            rel="noopener"
            className="inline-flex items-center gap-1 text-[0.8125rem] font-medium underline underline-offset-4"
          >
            How embedding works <ExternalLinkIcon aria-hidden className="size-3.5" />
            <span className="sr-only">(opens in a new tab)</span>
          </a>
        </Snippet>
      </Row>
      <Row name="Button">
        <Snippet code={popup} label="Copy the code: button" />
      </Row>
    </div>
  );
}

function Snippet({ code, label, children }: { code: string; label: string; children?: ReactNode }) {
  return (
    <>
      <pre className="overflow-x-auto rounded-sm border border-border bg-background px-3 py-2.5 font-mono text-xs leading-relaxed">
        <code>{code}</code>
      </pre>
      <div className="flex flex-wrap items-center gap-x-4 gap-y-2">
        <CopyWords value={code} label={label}>
          Copy code
        </CopyWords>
        {children}
      </div>
    </>
  );
}

/** One thing to share, its name on the left. */
function Row({ name, children }: { name: ReactNode; children: ReactNode }) {
  return (
    <div className="grid gap-x-6 gap-y-2.5 border-border px-5 py-5 not-last:border-b @3xl:grid-cols-[150px_minmax(0,1fr)]">
      <h3 className="flex h-fit items-center gap-1.5 text-sm font-medium @3xl:min-h-9">{name}</h3>
      <div className="grid min-w-0 content-start gap-3">{children}</div>
    </div>
  );
}

function Out({ href, label, children }: { href: string; label: string; children: ReactNode }) {
  return (
    <a
      href={href}
      target="_blank"
      rel="noopener noreferrer"
      aria-label={label}
      className={buttonVariants({ variant: "outline", size: "sm" })}
    >
      {children}
    </a>
  );
}
