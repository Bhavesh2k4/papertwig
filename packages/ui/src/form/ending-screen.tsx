"use client";

// What a visitor sees after submitting (builder refresh): the ending's cover, title and
// text, then a button or a redirect, share links and confetti, each only when the owner
// turned it on. In the builder's preview (editing) the title and text are edited in place
// and a redirect is described, never followed.

import type { FormDefinition } from "@papertwig/core";
import { shareLinks } from "@papertwig/core/form-access";
import { buttonVariants } from "@papertwig/ui/components/button";
import { ExternalLinkIcon } from "lucide-react";
import { useEffect } from "react";
import { Confetti } from "./confetti";
import { InlineText } from "./inline-text";

type Ending = NonNullable<FormDefinition["endings"]>[number];

/** A redirect waits this long, so the visitor sees the thank-you first. */
const REDIRECT_MS = 1500;

export function EndingScreen({
  ending,
  title,
  body,
  imageUrl,
  shareUrl,
  onEdit,
}: {
  ending: Ending | undefined;
  /** Title and text with answers recalled, or as typed while editing. */
  title: string;
  body: string;
  imageUrl?: (imageId: string) => string;
  /** The form's public address, for share buttons. */
  shareUrl?: string;
  /** Set in the builder's preview: edits the ending's title and text in place. */
  onEdit?: (patch: { title?: string; body?: string }) => void;
}) {
  const redirect = ending?.redirect;
  const editing = onEdit !== undefined;
  useEffect(() => {
    if (!redirect || editing) return;
    const timer = setTimeout(() => window.location.assign(redirect), REDIRECT_MS);
    return () => clearTimeout(timer);
  }, [redirect, editing]);

  const cover = ending?.imageId && imageUrl ? imageUrl(ending.imageId) : null;
  return (
    <section aria-live="polite" className="grid justify-items-center gap-4 py-8 text-center">
      {ending?.confetti ? <Confetti /> : null}
      {cover ? (
        <img
          src={cover}
          alt=""
          className="aspect-[16/9] w-full max-w-md rounded-xl border border-border object-cover"
        />
      ) : null}
      {onEdit ? (
        <InlineText
          label="Ending title"
          value={title}
          onChange={(v) => onEdit({ title: v })}
          className="text-center font-display text-h3 font-extrabold"
        />
      ) : (
        <h2 className="font-display text-h3 font-extrabold">{title}</h2>
      )}
      {onEdit ? (
        <InlineText
          label="Ending text"
          multiline
          placeholder="Add a message (optional)"
          value={body}
          onChange={(v) => onEdit({ body: v })}
          className="text-center text-muted-foreground"
        />
      ) : body ? (
        <p className="whitespace-pre-line text-muted-foreground">{body}</p>
      ) : null}
      {ending?.button ? (
        <a
          href={ending.button.url}
          target="_blank"
          rel="noopener noreferrer"
          className={buttonVariants({ size: "lg" })}
        >
          {ending.button.label} <ExternalLinkIcon aria-hidden />
        </a>
      ) : null}
      {redirect ? (
        <p className="text-sm text-muted-foreground">
          {editing ? "Visitors go on to " : "Taking you on to "}
          <a href={redirect} className="font-medium text-foreground underline underline-offset-4">
            {hostOf(redirect)}
          </a>
          {editing ? " after this screen." : "…"}
        </p>
      ) : null}
      {ending?.share && shareUrl ? (
        <nav aria-label="Share this form" className="flex flex-wrap justify-center gap-2">
          {shareLinks(shareUrl, title).map((s) => (
            <a
              key={s.network}
              href={s.href}
              target="_blank"
              rel="noopener noreferrer"
              className={buttonVariants({ variant: "outline", size: "sm" })}
            >
              Share on {s.network}
            </a>
          ))}
        </nav>
      ) : null}
    </section>
  );
}

function hostOf(url: string): string {
  try {
    return new URL(url).host;
  } catch {
    return url;
  }
}
