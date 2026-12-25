"use client";

// The page before the first question (owner, 2026-12-25): a title, a few words and a start
// button, laid out like the ending. In the builder's preview the title and text are edited in
// place, and the button leads nowhere.

import type { FormDefinition } from "@papertwig/core";
import { pictureOf } from "@papertwig/core/form-picture";
import type { FormTheme } from "@papertwig/core/form-theme";
import { Button } from "@papertwig/ui/components/button";
import { cn } from "@papertwig/ui/lib/utils";
import { ArrowRightIcon } from "lucide-react";
import { type CSSProperties, useEffect, useRef } from "react";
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

type Welcome = NonNullable<FormDefinition["welcome"]>;

export function WelcomeScreen({
  welcome,
  title,
  body,
  onStart,
  onEdit,
  imageUrl,
  badge,
  badgeHref,
  privacyUrl,
  style,
  theme,
  logo,
  tools,
}: {
  welcome: Welcome;
  /** Title and text with the link's values filled in, or as typed while editing. */
  title: string;
  body: string;
  onStart: () => void;
  onEdit?: (patch: { title?: string; body?: string }) => void;
  imageUrl?: (imageId: string) => string;
  badge: boolean;
  badgeHref?: string;
  privacyUrl?: string;
  style?: CSSProperties;
  theme: FormTheme;
  logo: string | null;
  tools?: PageTools;
}) {
  // Enter starts the form wherever the focus is not on something of its own.
  const start = useRef(onStart);
  useEffect(() => {
    start.current = onStart;
  }, [onStart]);
  const editing = onEdit !== undefined;
  useEffect(() => {
    if (editing) return;
    const onKey = (e: KeyboardEvent) => {
      if (e.key !== "Enter" || e.defaultPrevented) return;
      if (e.target instanceof Element && e.target.closest("a, button, input, textarea")) return;
      e.preventDefault();
      start.current();
    };
    document.addEventListener("keydown", onKey);
    return () => document.removeEventListener("keydown", onKey);
  }, [editing]);

  const picture = pictureOf(welcome);
  return (
    <div className={stage} style={style} {...stageLook(theme)} data-ready>
      <PageFrame
        picture={picture}
        src={picture && imageUrl ? imageUrl(picture.imageId) : null}
        logo={logo}
        theme={theme}
        imageUrl={imageUrl}
        tools={tools}
      >
        <section
          className={cn(
            "m-auto grid w-full max-w-[560px] justify-items-center px-6 py-12",
            pageMotion(theme),
          )}
        >
          {onEdit ? (
            <InlineText
              label="Welcome title"
              value={title}
              onChange={(v) => onEdit({ title: v })}
              className={screenTitle}
            />
          ) : (
            <h2 className={screenTitle}>{title}</h2>
          )}
          {onEdit ? (
            <InlineText
              label="Welcome text"
              multiline
              placeholder="Say what this is about (optional)"
              value={body}
              onChange={(v) => onEdit({ body: v })}
              className={cn("mt-2.5", screenText)}
            />
          ) : body ? (
            <p className={cn("mt-2.5 whitespace-pre-line", screenText)}>{body}</p>
          ) : null}
          <Button
            type="button"
            onClick={onStart}
            className={cn(
              "mt-7 h-11 gap-2 rounded-lg px-5 text-[0.9375rem] font-semibold",
              theme.buttonWide && "w-full",
              buttonLook(theme),
            )}
          >
            {welcome.button || "Start"}
            <ArrowRightIcon aria-hidden className="size-4" />
          </Button>
        </section>
        <div className="shrink-0 px-4 pb-4 @xl:px-6 @xl:pb-5">
          <StageFoot badge={badge} badgeHref={badgeHref} privacyUrl={privacyUrl} />
        </div>
      </PageFrame>
    </div>
  );
}
