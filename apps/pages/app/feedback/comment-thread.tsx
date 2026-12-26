"use client";

import { COMMENT_MAX, type CommentResponse } from "@papertwig/core/comment";
import { VOTER_NAME_MAX } from "@papertwig/core/feedback";
import { Button } from "@papertwig/ui/components/button";
import { Input } from "@papertwig/ui/components/input";
import { Label } from "@papertwig/ui/components/label";
import { Textarea } from "@papertwig/ui/components/textarea";
import { GoogleButton, OrLine } from "@papertwig/ui/google-button";
import { type FormEvent, useCallback, useEffect, useId, useRef, useState } from "react";
import { Turnstile, TurnstileFrame } from "../[formSlug]/turnstile";
import { type OwnComment, ownComments, promoteOwnComments, saveOwnComment } from "./comment-marks";
import { rememberByGoogle } from "./remember-by-google";
import { ReportButton } from "./report-button";

// An idea's comments and the box to add one (Phase 7 slice 4). Posts to /feedback/comment
// (lib/comment.ts). A browser the host remembers posts at once; any other is asked to continue
// with Google, which posts it at once, or for an email (with Turnstile, loaded only then) and
// that comment shows once the emailed link is opened. Others see a comment from the board's next rebuild, so this browser keeps its own
// in its storage (comment-marks.ts) and shows them until the page has them.

export type ShownComment = {
  id: string;
  author: string;
  body: string;
  /** Formatted on the server, so the browser's time zone can't change it. */
  date: string;
  createdAt: string;
};

const NOT_SENT = "Your comment could not be sent. Check your connection and try again.";
const WAIT = "Please wait for the check above to finish, then send again.";

export function CommentThread({
  ideaId,
  comments,
  builtAt,
  open,
  justConfirmed,
  turnstileSiteKey,
  turnstileFrame,
}: {
  ideaId: string;
  comments: ShownComment[];
  /** When the page's copy was built: this browser's own comments posted later still show. */
  builtAt: string;
  /** False when the board isn't taking comments (locked). */
  open: boolean;
  /** The emailed link was just opened in this browser: its waiting comments are posted. */
  justConfirmed: boolean;
  turnstileSiteKey: string;
  turnstileFrame?: string | undefined;
}) {
  const [own, setOwn] = useState<OwnComment[]>([]);
  useEffect(() => {
    if (justConfirmed) promoteOwnComments();
    setOwn(ownComments(ideaId));
  }, [ideaId, justConfirmed]);
  const shownIds = new Set(comments.map((c) => c.id));
  const extra = own.filter(
    (c) =>
      !shownIds.has(c.id) &&
      (c.state === "waiting" || (c.postedAt !== undefined && c.postedAt > builtAt)),
  );
  const total = comments.length + extra.filter((c) => c.state === "posted").length;

  return (
    <section
      id="comments"
      aria-labelledby="comments-heading"
      className="grid gap-4 border-t border-border p-5 sm:p-6"
    >
      <h2 id="comments-heading" className="text-base font-semibold">
        Comments <span className="font-normal text-subtle-foreground tabular-nums">{total}</span>
      </h2>
      {comments.length + extra.length > 0 ? (
        <ul className="divide-y divide-divider" data-testid="comment-list">
          {comments.map((c) => (
            <li key={c.id} className="grid gap-1 py-4 first:pt-0">
              <p className="flex flex-wrap items-baseline gap-x-3 text-[0.8125rem] text-muted-foreground">
                <span className="font-semibold text-foreground">{c.author}</span>
                <time dateTime={c.createdAt}>{c.date}</time>
                <ReportButton commentId={c.id} author={c.author} />
              </p>
              <p className="text-sm whitespace-pre-line break-words">{c.body}</p>
            </li>
          ))}
          {extra.map((c) => (
            <li key={c.id} className="grid gap-1 py-4 first:pt-0" data-testid="own-comment">
              <p className="flex flex-wrap items-baseline gap-x-3 text-[0.8125rem] text-muted-foreground">
                <span className="font-semibold text-foreground">{c.author ?? "You"}</span>
                <span>
                  {c.state === "waiting"
                    ? "Waiting for you to confirm by email"
                    : "Posted. Others see it within a few minutes."}
                </span>
              </p>
              <p className="text-sm whitespace-pre-line break-words">{c.body}</p>
            </li>
          ))}
        </ul>
      ) : (
        <p className="text-sm text-muted-foreground">No comments yet.</p>
      )}
      {open ? (
        <CommentForm
          ideaId={ideaId}
          onSaved={(c) => {
            saveOwnComment(ideaId, c);
            setOwn(ownComments(ideaId));
          }}
          turnstileSiteKey={turnstileSiteKey}
          turnstileFrame={turnstileFrame}
        />
      ) : null}
    </section>
  );
}

function CommentForm({
  ideaId,
  onSaved,
  turnstileSiteKey,
  turnstileFrame,
}: {
  ideaId: string;
  onSaved: (comment: OwnComment) => void;
  turnstileSiteKey: string;
  turnstileFrame?: string | undefined;
}) {
  const id = useId();
  const form = useRef<HTMLFormElement>(null);
  // Off until the script runs, as in FormRenderer: a click before that would send the form the
  // browser's way, which loses the comment and puts it in the address.
  const [ready, setReady] = useState(false);
  useEffect(() => setReady(true), []);
  const [sending, setSending] = useState(false);
  const [asking, setAsking] = useState(false);
  const [note, setNote] = useState<{ text: string; error: boolean } | null>(null);
  const [problems, setProblems] = useState<Record<string, string | undefined>>({});
  const token = useRef<string | null>(null);
  const resetCheck = useRef<() => void>(() => {});
  const onToken = useCallback((t: string | null) => {
    token.current = t;
  }, []);
  const onReset = useCallback((reset: () => void) => {
    resetCheck.current = reset;
  }, []);

  // `known`: Google just remembered this browser, so the comment needs no email.
  const send = async (from: HTMLFormElement, known = false) => {
    if (sending) return;
    const data = new FormData(from);
    const text = (name: string) => {
      const v = data.get(name);
      return typeof v === "string" ? v : "";
    };
    const body: Record<string, string> = { ideaId, body: text("body"), name: text("name") };
    const byEmail = asking && !known;
    if (byEmail) {
      if (!token.current) {
        setNote({ text: WAIT, error: true });
        return;
      }
      body.email = text("email");
      body.turnstileToken = token.current;
      body.website = text("website");
    }
    setSending(true);
    let reply: CommentResponse | null = null;
    try {
      const res = await fetch("/feedback/comment", {
        method: "POST",
        headers: { "content-type": "application/json" },
        body: JSON.stringify(body),
      });
      reply = (await res.json().catch(() => null)) as CommentResponse | null;
    } catch {
      reply = null;
    } finally {
      setSending(false);
    }
    if (!reply?.ok) {
      if (byEmail) resetCheck.current(); // a token works once
      setProblems(reply?.problems ?? {});
      setNote({ text: reply?.message ?? NOT_SENT, error: true });
      return;
    }
    setProblems({});
    if (reply.state === "need_email") {
      setAsking(true);
      setNote(null);
      return;
    }
    const author = body.name ? body.name : null;
    if (reply.comment) {
      const now = new Date().toISOString();
      onSaved({
        id: reply.comment.id,
        author,
        body: body.body ?? "",
        createdAt: reply.comment.createdAt,
        state: reply.state === "posted" ? "posted" : "waiting",
        ...(reply.state === "posted" ? { postedAt: now } : {}),
      });
    }
    form.current?.reset();
    setAsking(false);
    setNote({
      text:
        reply.state === "posted"
          ? "Thanks, your comment is posted."
          : reply.state === "check_email"
            ? "Check your email and open the link to post your comment."
            : "We sent you a link a few minutes ago. Open it to post your comment.",
      error: false,
    });
  };

  const submit = (event: FormEvent<HTMLFormElement>) => {
    event.preventDefault();
    void send(event.currentTarget);
  };
  const google = async () => {
    const failed = await rememberByGoogle();
    if (failed !== null) return setNote(failed ? { text: failed, error: true } : null);
    if (form.current) await send(form.current, true);
  };

  const problem = (field: string) =>
    problems[field] ? (
      <p id={`${id}-${field}-error`} className="text-sm text-destructive">
        {problems[field]}
      </p>
    ) : null;

  return (
    <form
      ref={form}
      onSubmit={submit}
      noValidate
      className="grid gap-4 border-t border-divider pt-5"
      data-testid="comment-form"
    >
      <div className="grid gap-2">
        <Label htmlFor={`${id}-body`}>Your comment</Label>
        <Textarea
          id={`${id}-body`}
          name="body"
          required
          maxLength={COMMENT_MAX}
          aria-invalid={problems.body ? true : undefined}
          aria-describedby={problems.body ? `${id}-body-error` : undefined}
        />
        {problem("body")}
      </div>
      <div className="grid gap-2">
        <Label htmlFor={`${id}-name`}>
          Your name <span className="font-normal text-muted-foreground">(optional, shown)</span>
        </Label>
        <Input
          id={`${id}-name`}
          name="name"
          maxLength={VOTER_NAME_MAX}
          autoComplete="name"
          aria-invalid={problems.name ? true : undefined}
          aria-describedby={problems.name ? `${id}-name-error` : undefined}
        />
        {problem("name")}
      </div>
      {asking ? (
        <>
          <GoogleButton onPress={google} disabled={sending} />
          <OrLine />
          <div className="grid gap-2">
            <Label htmlFor={`${id}-email`}>Your email, to confirm your comment</Label>
            <Input
              id={`${id}-email`}
              name="email"
              type="email"
              required
              autoComplete="email"
              autoFocus
              aria-invalid={problems.email ? true : undefined}
              aria-describedby={`${id}-email-hint${problems.email ? ` ${id}-email-error` : ""}`}
            />
            <p id={`${id}-email-hint`} className="text-xs text-muted-foreground">
              We'll email you a link. Your email is never shown.
            </p>
            {problem("email")}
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
        </>
      ) : null}
      <div className="flex flex-wrap items-center gap-3">
        <Button type="submit" disabled={!ready || sending} aria-busy={sending} className="min-h-11">
          {sending ? "Sending…" : asking ? "Send link" : "Post comment"}
        </Button>
        {asking ? (
          <Button type="button" variant="ghost" onClick={() => setAsking(false)}>
            Cancel
          </Button>
        ) : null}
      </div>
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
    </form>
  );
}
