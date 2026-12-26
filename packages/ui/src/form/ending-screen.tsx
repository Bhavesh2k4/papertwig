"use client";

// What a visitor sees after submitting (builder refresh): the ending's picture, title and
// text, then a button or a redirect, share links and confetti, each only when the owner
// turned it on. In the builder's preview (editing) the title and text are edited in place
// and a redirect is described, never followed. Owner's builder mockups: centred on the
// form's white stage, a 36px title, 17px text and a 44px button.

import type { FormDefinition } from "@papertwig/core";
import { shareLinks } from "@papertwig/core/form-access";
import { pictureOf } from "@papertwig/core/form-picture";
import type { FormTheme } from "@papertwig/core/form-theme";
import { buttonVariants } from "@papertwig/ui/components/button";
import { cn } from "@papertwig/ui/lib/utils";
import { ArrowRightIcon } from "lucide-react";
import { type CSSProperties, useEffect, useState } from "react";
import { ShareMark } from "../share-mark";
import { BadgeSlip } from "./badge-slip";
import { Confetti } from "./confetti";
import { InlineText } from "./inline-text";
import { PageFrame, type PageTools } from "./page-picture";
import {
  buttonLook,
  pageMotion,
  StageFoot,
  screenText,
  screenTitle,
  stage,
  stageLook,
} from "./stage";

type Ending = NonNullable<FormDefinition["endings"]>[number];

/** A redirect waits this long, so the visitor sees the thank-you first. */
const REDIRECT_MS = 1500;

export function EndingScreen({
  ending,
  title,
  body,
  imageUrl,
  shareUrl,
  shareText = "",
  badgeHref,
  badge = true,
  privacyUrl,
  onEdit,
  style,
  theme,
  logo,
  tools,
}: {
  ending: Ending | undefined;
  /** Title and text with answers recalled, or as typed while editing. */
  title: string;
  body: string;
  imageUrl?: (imageId: string) => string;
  /** The form's public address, for share buttons. */
  shareUrl?: string;
  /** What a share says: the title the owner gave the form's link, if any. */
  shareText?: string;
  /** The badge's link on a public form; unset, it is plain text. */
  badgeHref?: string;
  /** False when the form hides the badge (a paid plan's setting). */
  badge?: boolean;
  /** The owner's privacy notice, linked beside the badge. */
  privacyUrl?: string;
  /** Set in the builder's preview: edits the ending's title and text in place. */
  onEdit?: (patch: { title?: string; body?: string }) => void;
  /** The form's theme (theme-style.ts) and logo address. */
  style?: CSSProperties;
  theme: FormTheme;
  logo: string | null;
  /** The builder's controls for the logo and the picture. */
  tools?: PageTools;
}) {
  const redirect = ending?.redirect;
  const editing = onEdit !== undefined;
  // Embedded in another site (Phase 5 slice 1), the form may not move that page on its own
  // (browsers block it) nor load the target inside the frame, so the redirect becomes a
  // link that the visitor follows.
  const [framed, setFramed] = useState(false);
  useEffect(() => {
    if (!redirect || editing) return;
    if (window.self !== window.top) {
      setFramed(true);
      return;
    }
    const timer = setTimeout(() => window.location.assign(redirect), REDIRECT_MS);
    return () => clearTimeout(timer);
  }, [redirect, editing]);

  const picture = ending && pictureOf(ending);
  return (
    <div className={stage} style={style} {...stageLook(theme)}>
      <PageFrame
        picture={picture}
        src={picture && imageUrl ? imageUrl(picture.imageId) : null}
        logo={logo}
        theme={theme}
        imageUrl={imageUrl}
        tools={tools}
      >
        {/* Outside what moves in: it covers the window. */}
        {ending?.confetti ? <Confetti /> : null}
        <section
          aria-live="polite"
          className={cn(
            "m-auto grid w-full max-w-[520px] justify-items-center px-6 py-12",
            pageMotion(theme),
          )}
        >
          {onEdit ? (
            <InlineText
              label="Ending title"
              value={title}
              onChange={(v) => onEdit({ title: v })}
              className={screenTitle}
            />
          ) : (
            <h2 className={screenTitle}>{title}</h2>
          )}
          {onEdit ? (
            <InlineText
              label="Ending text"
              multiline
              placeholder="Add a message (optional)"
              value={body}
              onChange={(v) => onEdit({ body: v })}
              className={cn("mt-2.5", screenText)}
            />
          ) : body ? (
            <p className={cn("mt-2.5 whitespace-pre-line", screenText)}>{body}</p>
          ) : null}
          {ending?.button ? (
            <a
              href={ending.button.url}
              target="_blank"
              rel="noopener noreferrer"
              className={cn(
                buttonVariants(),
                "mt-7 h-11 gap-2 rounded-lg px-5 text-[0.9375rem] font-semibold",
                theme.buttonWide && "w-full",
                buttonLook(theme),
              )}
            >
              {ending.button.label}
              <span className="sr-only"> (opens in a new tab)</span>
              <ArrowRightIcon aria-hidden className="size-4" />
            </a>
          ) : null}
          {redirect && framed ? (
            <p className="mt-6 text-center text-sm text-muted-foreground">
              <a
                href={redirect}
                target="_top"
                className="font-medium text-foreground underline underline-offset-4"
              >
                Continue to {hostOf(redirect)}
              </a>
            </p>
          ) : redirect ? (
            <p className="mt-6 text-center text-sm text-muted-foreground">
              {editing ? "Visitors go on to " : "Taking you on to "}
              <a
                href={redirect}
                className="font-medium text-foreground underline underline-offset-4"
              >
                {hostOf(redirect)}
              </a>
              {editing ? " after this screen." : "…"}
            </p>
          ) : null}
          {ending?.share && shareUrl ? (
            <nav aria-label="Share this form" className="mt-6 flex flex-wrap justify-center gap-2">
              {shareLinks(shareUrl, shareText).map((s) => (
                <a
                  key={s.network}
                  href={s.href}
                  target="_blank"
                  rel="noopener noreferrer"
                  aria-label={`Share on ${s.network} (opens in a new tab)`}
                  title={s.network}
                  className={cn(buttonVariants({ variant: "outline" }), "h-11 min-w-11 px-3")}
                >
                  <ShareMark network={s.network} />
                </a>
              ))}
            </nav>
          ) : null}
        </section>
        {privacyUrl ? (
          <div className="shrink-0 px-4 pb-4 @xl:px-6 @xl:pb-5">
            <StageFoot badge={false} privacyUrl={privacyUrl} />
          </div>
        ) : null}
        {badge ? <BadgeSlip href={badgeHref} /> : null}
      </PageFrame>
    </div>
  );
}

function hostOf(url: string): string {
  try {
    return new URL(url).host;
  } catch {
    return url;
  }
}
