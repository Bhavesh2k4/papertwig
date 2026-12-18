"use client";

import type { VoteState } from "@papertwig/core/vote";
import { Button } from "@papertwig/ui/components/button";
import { Input } from "@papertwig/ui/components/input";
import { Label } from "@papertwig/ui/components/label";
import { useCallback, useEffect, useId, useRef, useState } from "react";
import { Turnstile, TurnstileFrame } from "../[formSlug]/turnstile";
import { promoteWaiting, setMark, useMark } from "./vote-marks";

// An idea's vote button (Phase 7 slice 1b). Posts the state wanted to /feedback/vote
// (lib/vote.ts). A browser the host remembers votes and takes back in one click; any other
// is asked for an email (with Turnstile, loaded only then), and the vote counts once the
// emailed link is opened. Counts on the board come from its copy, so a change shows there
// within a few minutes.

const NOT_SENT = "Your vote could not be sent. Check your connection and try again.";
const WAIT = "Please wait for the check above to finish, then send again.";

type Reply = { ok?: unknown; state?: unknown; message?: unknown };

export function VoteButton({
  ideaId,
  title,
  votes,
  turnstileSiteKey,
  turnstileFrame,
}: {
  ideaId: string;
  title: string;
  votes: number;
  turnstileSiteKey: string;
  turnstileFrame?: string;
}) {
  const mark = useMark(ideaId);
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
    if (state === "counted") setMark(ideaId, "voted");
    if (state === "removed") setMark(ideaId, null);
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

  const submitEmail = async (e: React.FormEvent<HTMLFormElement>) => {
    e.preventDefault();
    if (sending) return;
    if (!token.current) {
      setNote({ text: WAIT, error: true });
      return;
    }
    const form = new FormData(e.currentTarget);
    const reply = await send({
      vote: true,
      email: String(form.get("email") ?? ""),
      turnstileToken: token.current,
      website: String(form.get("website") ?? ""),
    });
    // A token works once: get a fresh one in case the visitor tries again.
    if (reply?.ok !== true) resetCheck.current();
    settle(reply, true);
  };

  return (
    <div className="grid gap-3">
      <div className="flex flex-wrap items-center gap-3">
        <Button
          variant={voted ? "default" : "outline"}
          aria-pressed={voted}
          aria-label={`${voted ? "Voted" : "Vote"} for ${title}, ${votes} ${votes === 1 ? "vote" : "votes"}`}
          disabled={sending}
          onClick={press}
          className="min-h-11 gap-2"
          data-testid="vote-button"
        >
          <svg aria-hidden="true" viewBox="0 0 16 16" className="size-4" fill="currentColor">
            <path d="M8 3.5 13.5 10h-11L8 3.5Z" />
          </svg>
          <span>{voted ? "Voted" : "Vote"}</span>
          <span className="tabular-nums" data-testid="vote-count">
            {votes}
          </span>
        </Button>
        {mark === "waiting" && !note ? (
          <span className="text-sm text-muted-foreground">Waiting for you to confirm by email</span>
        ) : null}
      </div>
      {asking ? (
        <form
          onSubmit={submitEmail}
          noValidate
          className="grid gap-3 rounded-lg border border-border p-3"
          data-testid="vote-email-form"
        >
          <div className="grid gap-2">
            <Label htmlFor={`${id}-email`}>Your email, to confirm your vote</Label>
            <Input
              id={`${id}-email`}
              name="email"
              type="email"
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
              <input name="website" type="text" tabIndex={-1} autoComplete="off" />
            </label>
          </div>
          {turnstileFrame ? (
            <TurnstileFrame src={turnstileFrame} onToken={onToken} onReset={onReset} />
          ) : (
            <Turnstile siteKey={turnstileSiteKey} onToken={onToken} onReset={onReset} />
          )}
          <div className="flex flex-wrap gap-3">
            <Button type="submit" disabled={sending}>
              {sending ? "Sending…" : "Send link"}
            </Button>
            <Button type="button" variant="ghost" onClick={() => setAsking(false)}>
              Cancel
            </Button>
          </div>
        </form>
      ) : null}
      {note ? (
        <p
          role={note.error ? "alert" : "status"}
          className={
            note.error ? "text-sm font-medium text-destructive" : "text-sm text-muted-foreground"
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
