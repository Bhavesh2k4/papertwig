"use client";

import type { VoteState } from "@papertwig/core/vote";
import { Button } from "@papertwig/ui/components/button";
import { Input } from "@papertwig/ui/components/input";
import { Label } from "@papertwig/ui/components/label";
import { GoogleButton, OrLine } from "@papertwig/ui/google-button";
import { type ReactNode, useCallback, useEffect, useId, useRef, useState } from "react";
import { Turnstile, TurnstileFrame } from "../[formSlug]/turnstile";
import { rememberByGoogle } from "./remember-by-google";
import { promoteWaiting, setMark, useMark } from "./vote-marks";

// An idea's vote box, beside its words (Phase 7 slice 1b). Posts the state wanted to /feedback/vote
// (lib/vote.ts). A browser the host remembers votes and takes back in one click; any other
// is asked to continue with Google, which counts it at once, or for an email (with Turnstile,
// loaded only then), and that vote counts once the emailed link is opened. Counts on the board
// come from its copy, which takes a few minutes, so this visitor's own press is added here.

const NOT_SENT = "Your vote could not be sent. Check your connection and try again.";
const WAIT = "Please wait for the check above to finish, then send again.";

type Reply = { ok?: unknown; state?: unknown; message?: unknown };

export function VoteButton({
  ideaId,
  title,
  votes,
  turnstileSiteKey,
  turnstileFrame,
  children,
}: {
  ideaId: string;
  title: string;
  votes: number;
  turnstileSiteKey: string;
  turnstileFrame?: string | undefined;
  /** The idea's words, beside the box; what a vote still needs opens under them. */
  children: ReactNode;
}) {
  const mark = useMark(ideaId);
  /** Votes pressed or taken back since the page's copy. */
  const [moved, setMoved] = useState(0);
  const count = Math.max(0, votes + moved);
  const [sending, setSending] = useState(false);
  const [asking, setAsking] = useState(false);
  const [note, setNote] = useState<{ text: string; error: boolean } | null>(null);
  const token = useRef<string | null>(null);
  const resetCheck = useRef<() => void>(() => {});
  const onToken = useCallback((t: string | null) => {
    token.current = t;
  }, []);
  const onReset = useCallback((reset: () => void) => {
    resetCheck.current = reset;
  }, []);
  const id = useId();
  const emailInput = useRef<HTMLInputElement>(null);
  const honeypot = useRef<HTMLInputElement>(null);
  const voted = mark === "voted";

  const send = async (body: Record<string, unknown>): Promise<Reply | null> => {
    setSending(true);
    try {
      const res = await fetch("/feedback/vote", {
        method: "POST",
        headers: { "content-type": "application/json" },
        body: JSON.stringify({ ideaId, ...body }),
      });
      return (await res.json().catch(() => null)) as Reply | null;
    } catch {
      return null;
    } finally {
      setSending(false);
    }
  };

  const settle = (reply: Reply | null, wanted: boolean) => {
    const state = reply?.ok === true ? (reply.state as VoteState) : null;
    if (state === "counted") {
      setMark(ideaId, "voted");
      if (mark !== "voted") setMoved((n) => n + 1);
    }
    if (state === "removed") {
      setMark(ideaId, null);
      setMoved((n) => n - 1);
    }
    if (state === "check_email" || state === "sent_already") {
      setMark(ideaId, "waiting");
      setAsking(false);
      setNote({
        text:
          state === "check_email"
            ? "Check your email and open the link to count your vote."
            : "We sent you a link a few minutes ago. Open it to count your vote.",
        error: false,
      });
      return;
    }
    if (state === "need_email") {
      setAsking(true);
      setNote(null);
      return;
    }
    if (state) {
      setAsking(false);
      setNote(null);
      return;
    }
    // A taken-back vote this browser can no longer change: forget the mark.
    if (!wanted && mark === "voted") setMark(ideaId, null);
    setNote({ text: typeof reply?.message === "string" ? reply.message : NOT_SENT, error: true });
  };

  const press = async () => {
    if (sending) return;
    const wanted = !voted;
    settle(await send({ vote: wanted }), wanted);
  };

  const submitEmail = async () => {
    if (sending) return;
    if (!token.current) {
      setNote({ text: WAIT, error: true });
      return;
    }
    const reply = await send({
      vote: true,
      email: emailInput.current?.value ?? "",
      turnstileToken: token.current,
      website: honeypot.current?.value ?? "",
    });
    // A token works once: get a fresh one in case the visitor tries again.
    if (reply?.ok !== true) resetCheck.current();
    settle(reply, true);
  };

  // Google remembers this browser, so the vote sent after it counts at once.
  const google = async () => {
    const failed = await rememberByGoogle();
    if (failed === null) return settle(await send({ vote: true }), true);
    setNote(failed ? { text: failed, error: true } : null);
  };

  return (
    <div className="grid grid-cols-[auto_minmax(0,1fr)] items-start gap-x-4">
      <button
        type="button"
        aria-pressed={voted}
        aria-label={`${voted ? "Voted" : "Vote"} for ${title}, ${count} ${count === 1 ? "vote" : "votes"}`}
        disabled={sending}
        onClick={press}
        className="grid h-14 w-14 cursor-pointer place-content-center place-items-center gap-0.5 rounded-sm border border-input bg-card text-sm font-semibold tabular-nums transition-colors outline-none hover:border-foreground focus-visible:ring-2 focus-visible:ring-ring focus-visible:ring-offset-2 disabled:opacity-60 aria-pressed:border-primary aria-pressed:bg-primary aria-pressed:text-primary-foreground"
        data-testid="vote-button"
      >
        <svg
          aria-hidden="true"
          viewBox="0 0 16 16"
          className="size-3.5"
          fill="none"
          stroke="currentColor"
          strokeWidth="1.75"
          strokeLinecap="round"
          strokeLinejoin="round"
        >
          <path d="m3.5 10 4.5-4.5 4.5 4.5" />
        </svg>
        <span data-testid="vote-count">{count}</span>
      </button>
      {children}
      {mark === "waiting" && !note ? (
        <p className="col-span-full mt-3 text-sm text-muted-foreground sm:col-start-2">
          Waiting for you to confirm by email
        </p>
      ) : null}
      {asking ? (
        // Not a <form>: this panel can sit inside the idea form's similar ideas.
        <fieldset
          aria-labelledby={`${id}-email-label`}
          className="col-span-full m-0 mt-3 grid min-w-0 gap-3 rounded-sm border border-border bg-background p-4 sm:col-start-2"
          data-testid="vote-email-form"
        >
          <GoogleButton onPress={google} disabled={sending} />
          <OrLine />
          <div className="grid gap-2">
            <Label id={`${id}-email-label`} htmlFor={`${id}-email`}>
              Your email, to confirm your vote
            </Label>
            <Input
              id={`${id}-email`}
              ref={emailInput}
              name="email"
              type="email"
              onKeyDown={(e) => {
                if (e.key !== "Enter") return;
                e.preventDefault();
                void submitEmail();
              }}
              required
              autoComplete="email"
              autoFocus
            />
            <p className="text-xs text-muted-foreground">
              We'll email you a link. Your email is never shown.
            </p>
          </div>
          {/* The honeypot: off screen, out of the tab order and hidden from assistive
              technology, so only bots fill it. */}
          <div aria-hidden="true" className="absolute -left-[9999px] h-px w-px overflow-hidden">
            <label>
              Leave this empty
              <input ref={honeypot} name="website" type="text" tabIndex={-1} autoComplete="off" />
            </label>
          </div>
          {turnstileFrame ? (
            <TurnstileFrame src={turnstileFrame} onToken={onToken} onReset={onReset} />
          ) : (
            <Turnstile siteKey={turnstileSiteKey} onToken={onToken} onReset={onReset} />
          )}
          <div className="flex flex-wrap gap-3">
            <Button type="button" disabled={sending} onClick={() => void submitEmail()}>
              {sending ? "Sending…" : "Send link"}
            </Button>
            <Button type="button" variant="ghost" onClick={() => setAsking(false)}>
              Cancel
            </Button>
          </div>
        </fieldset>
      ) : null}
      {note ? (
        <p
          role={note.error ? "alert" : "status"}
          className={
            note.error
              ? "col-span-full mt-3 text-sm font-medium text-destructive sm:col-start-2"
              : "col-span-full mt-3 text-sm text-muted-foreground sm:col-start-2"
          }
        >
          {note.text}
        </p>
      ) : null}
    </div>
  );
}

/** On the board after the emailed link was opened in this browser: its waiting votes count. */
export function PromoteWaiting() {
  useEffect(() => promoteWaiting(), []);
  return null;
}
