"use client";

import {
  IDEA_DETAILS_MAX,
  IDEA_TITLE_MAX,
  IDEA_TITLE_MIN,
  type IdeaStatus,
  VOTER_NAME_MAX,
} from "@papertwig/core/feedback";
import { ideaIndex, similarIdeas } from "@papertwig/core/idea-search";
import { Button } from "@papertwig/ui/components/button";
import { Input } from "@papertwig/ui/components/input";
import { Label } from "@papertwig/ui/components/label";
import { Textarea } from "@papertwig/ui/components/textarea";
import { useCallback, useDeferredValue, useId, useMemo, useRef, useState } from "react";
import { Turnstile, TurnstileFrame } from "../[formSlug]/turnstile";
import { ShippedVotes, StatusBadge } from "./status-badge";
import { VoteButton } from "./vote-button";

// Suggest an idea (Phase 7 slice 1a). Closed until the visitor opens it, so Turnstile's
// script loads only for someone about to write. While the title is typed, up to three
// ideas already on the board with a similar title show with their Vote button (slice 2,
// core similarIdeas), so a visitor can vote instead of posting it again. Posts JSON to /feedback/submit
// (lib/idea-submit.ts); the idea waits for the owner's approval before it is on the board.

const NOT_SENT = "Your idea could not be sent. Check your connection and try again.";
const WAIT = "Please wait for the check above to finish, then send again.";

type Field = "title" | "details" | "categoryId" | "name" | "email";
type Reply = { ok?: unknown; message?: unknown; problems?: unknown };

export function IdeaForm({
  categories,
  ideas,
  turnstileSiteKey,
  turnstileFrame,
}: {
  categories: { id: string; name: string }[];
  /** The board's ideas, to find ones like the title being typed. */
  /** Shipped ones too (slice 5): they show as done, with no Vote button. */
  ideas: { id: string; title: string; votes: number; status: IdeaStatus }[];
  turnstileSiteKey: string;
  /** On a custom domain: the challenge frame on the project's pages host (lib/challenge.ts). */
  turnstileFrame?: string;
}) {
  const [open, setOpen] = useState(false);
  const [sending, setSending] = useState(false);
  const [sent, setSent] = useState(false);
  const [message, setMessage] = useState<string | null>(null);
  const [problems, setProblems] = useState<Partial<Record<Field, string>>>({});
  const token = useRef<string | null>(null);
  const resetCheck = useRef<() => void>(() => {});
  const onToken = useCallback((t: string | null) => {
    token.current = t;
  }, []);
  const onReset = useCallback((reset: () => void) => {
    resetCheck.current = reset;
  }, []);
  const id = useId();
  const [title, setTitle] = useState("");
  const typed = useDeferredValue(title);
  const index = useMemo(
    () => (open ? ideaIndex(ideas.map((i) => ({ ...i, details: "" }))) : null),
    [open, ideas],
  );
  const similar = useMemo(() => {
    if (!index) return [];
    const byId = new Map(ideas.map((i) => [i.id, i]));
    return similarIdeas(index, typed).flatMap((found) => byId.get(found) ?? []);
  }, [index, ideas, typed]);

  if (sent) {
    return (
      <div
        role="status"
        className="grid justify-items-start gap-3 rounded-xl border border-border bg-card p-4"
      >
        <p className="font-medium">Thanks! Your idea is in.</p>
        <p className="text-sm text-muted-foreground">It shows here once it's been approved.</p>
        <Button variant="outline" onClick={() => setSent(false)}>
          Suggest another
        </Button>
      </div>
    );
  }
  if (!open) {
    return (
      <Button size="lg" className="justify-self-start" onClick={() => setOpen(true)}>
        Suggest an idea
      </Button>
    );
  }

  const submit = async (e: React.FormEvent<HTMLFormElement>) => {
    e.preventDefault();
    if (sending) return;
    if (!token.current) {
      setMessage(WAIT);
      return;
    }
    const form = new FormData(e.currentTarget);
    const text = (name: string) => String(form.get(name) ?? "");
    setSending(true);
    setMessage(null);
    let body: Reply | null = null;
    try {
      const res = await fetch("/feedback/submit", {
        method: "POST",
        headers: { "content-type": "application/json" },
        body: JSON.stringify({
          title: text("title"),
          details: text("details"),
          categoryId: text("categoryId") || null,
          name: text("name"),
          email: text("email"),
          turnstileToken: token.current,
          website: text("website"),
        }),
      });
      body = (await res.json().catch(() => null)) as Reply | null;
    } catch {
      body = null;
    }
    setSending(false);
    if (body?.ok === true) {
      setProblems({});
      setTitle("");
      setOpen(false);
      setSent(true);
      return;
    }
    // A token works once: get a fresh one before the visitor tries again.
    resetCheck.current();
    setMessage(typeof body?.message === "string" ? body.message : NOT_SENT);
    setProblems(isProblems(body?.problems) ? body.problems : {});
  };

  const fieldId = (f: Field) => `${id}-${f}`;
  const error = (f: Field) =>
    problems[f] ? (
      <p id={`${fieldId(f)}-error`} className="text-sm font-medium text-destructive">
        {problems[f]}
      </p>
    ) : null;
  const invalid = (f: Field) =>
    problems[f] ? { "aria-invalid": true, "aria-describedby": `${fieldId(f)}-error` } : {};

  return (
    <form
      onSubmit={submit}
      noValidate
      aria-labelledby={`${id}-heading`}
      className="grid gap-4 rounded-xl border border-border bg-card p-4 sm:p-6"
      data-testid="idea-form"
    >
      <h2 id={`${id}-heading`} className="text-lg font-medium">
        Suggest an idea
      </h2>
      <div className="grid gap-2">
        <Label htmlFor={fieldId("title")}>Title</Label>
        <Input
          id={fieldId("title")}
          name="title"
          required
          minLength={IDEA_TITLE_MIN}
          maxLength={IDEA_TITLE_MAX}
          autoFocus
          value={title}
          onChange={(e) => setTitle(e.target.value)}
          {...invalid("title")}
        />
        {error("title")}
      </div>
      {similar.length > 0 ? (
        <section
          aria-labelledby={`${id}-similar`}
          className="grid gap-3 rounded-lg border border-border bg-muted/40 p-3"
          data-testid="similar-ideas"
        >
          <h3 id={`${id}-similar`} className="text-sm font-medium">
            Similar ideas already on the board. Vote for one instead?
          </h3>
          <ul className="grid gap-3">
            {similar.map((i) => (
              <li key={i.id} className="grid gap-2">
                <p className="flex flex-wrap items-center gap-2 text-sm break-words">
                  <a
                    href={`/feedback/${i.id}`}
                    className="rounded-sm outline-none hover:underline focus-visible:ring-2 focus-visible:ring-ring"
                  >
                    {i.title}
                  </a>
                  <StatusBadge status={i.status} />
                </p>
                {i.status === "shipped" ? (
                  <ShippedVotes votes={i.votes} />
                ) : (
                  <VoteButton
                    ideaId={i.id}
                    title={i.title}
                    votes={i.votes}
                    turnstileSiteKey={turnstileSiteKey}
                    turnstileFrame={turnstileFrame}
                  />
                )}
              </li>
            ))}
          </ul>
        </section>
      ) : null}
      <div className="grid gap-2">
        <Label htmlFor={fieldId("details")}>
          Details <span className="font-normal text-muted-foreground">(optional)</span>
        </Label>
        <Textarea
          id={fieldId("details")}
          name="details"
          maxLength={IDEA_DETAILS_MAX}
          {...invalid("details")}
        />
        {error("details")}
      </div>
      {categories.length > 0 ? (
        <div className="grid gap-2">
          <Label htmlFor={fieldId("categoryId")}>
            Category <span className="font-normal text-muted-foreground">(optional)</span>
          </Label>
          <select
            id={fieldId("categoryId")}
            name="categoryId"
            defaultValue=""
            className="h-11 w-full rounded-lg border border-input bg-card px-3 text-base outline-none focus-visible:border-ring focus-visible:ring-3 focus-visible:ring-ring md:text-sm"
            {...invalid("categoryId")}
          >
            <option value="">None</option>
            {categories.map((c) => (
              <option key={c.id} value={c.id}>
                {c.name}
              </option>
            ))}
          </select>
          {error("categoryId")}
        </div>
      ) : null}
      <div className="grid gap-4 sm:grid-cols-2">
        <div className="grid content-start gap-2">
          <Label htmlFor={fieldId("name")}>
            Your name <span className="font-normal text-muted-foreground">(optional)</span>
          </Label>
          <Input
            id={fieldId("name")}
            name="name"
            maxLength={VOTER_NAME_MAX}
            autoComplete="name"
            {...invalid("name")}
          />
          {error("name")}
        </div>
        <div className="grid content-start gap-2">
          <Label htmlFor={fieldId("email")}>Email</Label>
          <Input
            id={fieldId("email")}
            name="email"
            type="email"
            required
            autoComplete="email"
            {...invalid("email")}
          />
          {error("email")}
        </div>
      </div>
      <p className="text-xs text-muted-foreground">
        Your email is never shown. Your name, if you give one, is shown with your idea.
      </p>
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
      {message ? (
        <p role="alert" className="text-sm font-medium text-destructive">
          {message}
        </p>
      ) : null}
      <div className="flex flex-wrap gap-3">
        <Button type="submit" size="lg" disabled={sending}>
          {sending ? "Sending…" : "Send idea"}
        </Button>
        <Button type="button" size="lg" variant="ghost" onClick={() => setOpen(false)}>
          Cancel
        </Button>
      </div>
    </form>
  );
}

function isProblems(value: unknown): value is Partial<Record<Field, string>> {
  return (
    typeof value === "object" &&
    value !== null &&
    Object.values(value).every((v) => typeof v === "string")
  );
}
