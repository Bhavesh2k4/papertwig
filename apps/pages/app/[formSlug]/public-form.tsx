"use client";

import type { FormDefinition } from "@papertwig/core";
import { type FormProgress, FormRenderer, type Submit, type Upload } from "@papertwig/ui/form";
import { useCallback, useEffect, useRef, useState } from "react";
import { emailCodes } from "./email-codes.ts";
import { savedAnswers } from "./saved-answers.ts";
import { tokenWait } from "./token-wait.ts";
import { Turnstile, TurnstileFrame } from "./turnstile";

const FAILED = "The file could not be saved. Please try again.";
const NOT_SENT = "Your answers could not be sent. Check your connection and try again.";
const WAIT = "Please finish the check above, then submit again.";
/** How long a submit waits for the check, which may ask the visitor to tick a box. */
const WAIT_MS = 30_000;

// Files go to this host's /uploads (Phase 3 slice 6), which checks them again by their
// bytes. The name travels URI-encoded because headers carry only Latin-1.
function uploader(formSlug: string): Upload {
  return async (questionId, file) => {
    const query = new URLSearchParams({ form: formSlug, question: questionId });
    try {
      const res = await fetch(`/uploads?${query}`, {
        method: "POST",
        body: file,
        headers: {
          "content-type": "application/octet-stream",
          "x-file-name": encodeURIComponent(file.name),
        },
      });
      const body: unknown = await res.json().catch(() => null);
      if (typeof body === "object" && body !== null) {
        const b = body as { ok?: unknown; id?: unknown; message?: unknown };
        if (b.ok === true && typeof b.id === "string") return { ok: true, id: b.id };
        if (typeof b.message === "string") return { ok: false, message: b.message };
      }
      return { ok: false, message: FAILED };
    } catch {
      return { ok: false, message: FAILED };
    }
  };
}

// Form analytics (Phase 5 slice 7): this host's /api/events, sent in the background and
// never waited on or retried. keepalive lets the last one out as the visitor leaves. A
// blocked or failed request is simply not counted; nothing on the page depends on it.
function tracker(formSlug: string) {
  return (event: { kind: "view" } | FormProgress) => {
    try {
      fetch("/api/events", {
        method: "POST",
        keepalive: true,
        headers: { "content-type": "application/json" },
        body: JSON.stringify({ form: formSlug, ...event }),
      }).catch(() => {});
    } catch {
      // A browser without fetch or keepalive: not counted.
    }
  };
}

/** Pictures (choices, ending covers) are public on the form's own host. */
const imageUrl = (imageId: string) => `/files/${imageId}`;

type Reply = { ok?: unknown; message?: unknown; problems?: unknown };

export function PublicForm({
  formSlug,
  versionId,
  saves,
  definition,
  hidden,
  initial,
  refCode,
  shareUrl,
  badgeHref,
  turnstileSiteKey,
  turnstileFrame,
}: {
  formSlug: string;
  versionId: string;
  /** Keeps unfinished answers in this browser (core savesAnswers). */
  saves: boolean;
  definition: FormDefinition;
  hidden: Record<string, string>;
  initial: Record<string, unknown>;
  /** A waitlist link's `?ref=` code, sent with the answers; the server ignores it elsewhere. */
  refCode: string | null;
  shareUrl: string | undefined;
  /** The badge's tagged link to our landing page (Phase 5 slice 2). */
  badgeHref: string;
  turnstileSiteKey: string;
  /** On a custom domain: the challenge frame on the project's pages host (lib/challenge.ts). */
  turnstileFrame?: string;
}) {
  // One key per fill of the form: a double click or a retry stores one response (slice 7).
  const [idempotencyKey] = useState(() => crypto.randomUUID());
  const [check] = useState(tokenWait);
  const resetCheck = useRef<() => void>(() => {});
  const honeypot = useRef<HTMLInputElement>(null);
  const onReset = useCallback((reset: () => void) => {
    resetCheck.current = reset;
  }, []);
  const [saved] = useState(() =>
    saves ? savedAnswers(formSlug, versionId, () => window.localStorage) : undefined,
  );
  const [track] = useState(() => tracker(formSlug));
  // Once per page load, even when React runs effects twice in development.
  const viewed = useRef(false);
  useEffect(() => {
    if (viewed.current) return;
    viewed.current = true;
    track({ kind: "view" });
  }, [track]);

  const codes = emailCodes({
    formSlug,
    versionId,
    token: () => check.get(WAIT_MS),
    onUsed: () => resetCheck.current(),
  });
  const submit: Submit = async ({ answers, hidden: hiddenValues, confirmed }) => {
    const token = await check.get(WAIT_MS);
    if (!token) return { ok: false, message: WAIT };
    let body: Reply | null = null;
    try {
      const res = await fetch(`/submit?${new URLSearchParams({ form: formSlug })}`, {
        method: "POST",
        headers: { "content-type": "application/json" },
        body: JSON.stringify({
          versionId,
          idempotencyKey,
          answers,
          hidden: hiddenValues,
          turnstileToken: token,
          website: honeypot.current?.value ?? "",
          ref: refCode ?? undefined,
          confirmed,
        }),
      });
      body = (await res.json().catch(() => null)) as Reply | null;
    } catch {
      // A lost reply may still have been stored; the same key makes a retry safe.
      return { ok: false, message: NOT_SENT };
    }
    if (body?.ok === true) return { ok: true };
    // A token works once: get a fresh one before the visitor tries again.
    resetCheck.current();
    return {
      ok: false,
      message: typeof body?.message === "string" ? body.message : NOT_SENT,
      problems: isProblems(body?.problems) ? body.problems : undefined,
    };
  };

  return (
    <FormRenderer
      definition={definition}
      hidden={hidden}
      initial={initial}
      saved={saved}
      shareUrl={shareUrl}
      badgeHref={badgeHref}
      onSubmit={submit}
      codes={codes}
      onProgress={track}
      upload={uploader(formSlug)}
      imageUrl={imageUrl}
      beforeSubmit={
        <>
          {/* The honeypot: off screen, out of the tab order and hidden from assistive
              technology, so only bots fill it. */}
          <div aria-hidden="true" className="absolute -left-[9999px] h-px w-px overflow-hidden">
            <label>
              Leave this empty
              <input ref={honeypot} name="website" type="text" tabIndex={-1} autoComplete="off" />
            </label>
          </div>
          {turnstileFrame ? (
            <TurnstileFrame src={turnstileFrame} onToken={check.set} onReset={onReset} />
          ) : (
            <Turnstile siteKey={turnstileSiteKey} onToken={check.set} onReset={onReset} />
          )}
        </>
      }
    />
  );
}

function isProblems(value: unknown): value is Record<string, string> {
  return (
    typeof value === "object" &&
    value !== null &&
    Object.values(value).every((v) => typeof v === "string")
  );
}
