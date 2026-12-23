"use client";

import { type SignupSource, withSignupSource } from "@papertwig/core/badge";
import { EMAIL_PROBLEMS, emailProblem, suggestEmail } from "@papertwig/core/email-hint";
import { withOAuthQuery } from "@papertwig/core/mcp";
import { cn } from "@papertwig/ui/lib/utils";
import { LoaderCircleIcon } from "lucide-react";
import { useCallback, useEffect, useRef, useState } from "react";
import { SheetsTile } from "./auth-art";
import { GoogleG } from "./auth-shell";
import { type Phase, PrimaryButton, Rise } from "./card-parts";
import { EmailField } from "./email-field";
import { SentPane } from "./sent-pane";

/** sessionStorage key for the address this tab sent a link to (resend, the sent state). */
const LAST_EMAIL_KEY = "papertwig:sign-in-email";
const RESEND_SECONDS = 30;
const SENT_MS = 750;

export type SendError = "email" | "rate" | "send";

// The sign-in card (owner's sign-in design, Phase 5b). Without JavaScript both forms are
// plain posts and the email route redirects back here with ?sent=1 or ?error=. With it,
// the email form posts with fetch, the button turns green ("Link sent") and the same card
// shows "Check your inbox" with the address, which never goes into a URL.
export function SignInCard({
  source,
  oauthQuery,
  initialSent,
  initialError,
  alert,
  messages,
  minutes,
}: {
  source: SignupSource | null;
  /** An AI app's signed sign-in request (Phase 8b), sent with both forms so it continues. */
  oauthQuery: string | null;
  initialSent: boolean;
  initialError: string | null;
  alert: string | null;
  messages: Record<SendError, string>;
  minutes: number;
}) {
  const [phase, setPhase] = useState<Phase>(initialSent ? "sent" : "form");
  const [email, setEmail] = useState("");
  const [sentTo, setSentTo] = useState<string | null>(null);
  const [problem, setProblem] = useState<keyof typeof EMAIL_PROBLEMS | null>(null);
  const [serverError, setServerError] = useState(initialError);
  const [suggestion, setSuggestion] = useState<string | null>(null);
  const [scripted, setScripted] = useState(false);
  const [countdown, setCountdown] = useState(initialSent ? RESEND_SECONDS : 0);
  const [resent, setResent] = useState(false);
  const [resendError, setResendError] = useState<string | null>(null);
  const [google, setGoogle] = useState(false);
  const inputRef = useRef<HTMLInputElement>(null);
  const fieldRef = useRef<HTMLDivElement>(null);
  const sentHeadingRef = useRef<HTMLHeadingElement>(null);
  const timer = useRef<ReturnType<typeof setTimeout>>(undefined);
  // Set when the panes swap by a person's action; focus follows once the new pane is no
  // longer inert (after React renders it), not on a page that opens already sent.
  const moveFocus = useRef(false);

  const signInPath = withOAuthQuery(withSignupSource("/sign-in", source), oauthQuery);
  const error = problem ? EMAIL_PROBLEMS[problem] : serverError;
  const valid = emailProblem(email) === null;
  const busy = phase === "sending" || phase === "done";
  const sent = phase === "sent";
  const hint = error ? "error" : suggestion ? "suggest" : "helper";

  useEffect(() => {
    setScripted(true);
    // An address typed before the script took over (a slow connection) is kept.
    const typed = inputRef.current?.value;
    if (typed) setEmail(typed);
    if (initialSent) {
      try {
        setSentTo(sessionStorage.getItem(LAST_EMAIL_KEY));
      } catch {
        setSentTo(null);
      }
    }
    // A page restored from the back-forward cache gets its buttons back.
    const onPageShow = () => setGoogle(false);
    window.addEventListener("pageshow", onPageShow);
    return () => {
      window.removeEventListener("pageshow", onPageShow);
      clearTimeout(timer.current);
    };
  }, [initialSent]);

  useEffect(() => {
    if (!moveFocus.current) return;
    moveFocus.current = false;
    if (phase === "sent") sentHeadingRef.current?.focus();
    if (phase === "form") {
      inputRef.current?.focus();
      inputRef.current?.select();
    }
  }, [phase]);

  useEffect(() => {
    if (countdown <= 0) return;
    const id = setTimeout(() => setCountdown((c) => c - 1), 1000);
    return () => clearTimeout(id);
  }, [countdown]);

  const shake = useCallback(() => {
    inputRef.current?.focus();
    if (window.matchMedia("(prefers-reduced-motion: reduce)").matches) return;
    fieldRef.current?.animate(
      [0, -8, 7, -5, 3, -1.5, 0].map((x) => ({ transform: `translateX(${x}px)` })),
      { duration: 460, easing: "ease-out" },
    );
  }, []);

  const post = useCallback(
    async (address: string): Promise<SendError | null> => {
      const body = new FormData();
      body.set("email", address);
      if (source) body.set("from", source);
      if (oauthQuery) body.set("oauth_query", oauthQuery);
      try {
        const res = await fetch("/sign-in/email", {
          method: "POST",
          body,
          headers: { accept: "application/json" },
        });
        const data = (await res.json().catch(() => null)) as {
          ok?: boolean;
          error?: string;
        } | null;
        if (res.ok && data?.ok) return null;
        const code = data?.error;
        return code === "email" || code === "rate" ? code : "send";
      } catch {
        return "send";
      }
    },
    [source, oauthQuery],
  );

  async function onSubmit(event: React.FormEvent<HTMLFormElement>) {
    event.preventDefault();
    if (phase !== "form") return;
    const address = email.trim();
    const found = emailProblem(address);
    if (found) {
      setProblem(found);
      setSuggestion(null);
      shake();
      return;
    }
    setEmail(address);
    setSuggestion(null);
    setServerError(null);
    setPhase("sending");
    const failed = await post(address);
    if (failed) {
      setPhase("form");
      setServerError(messages[failed]);
      shake();
      return;
    }
    try {
      sessionStorage.setItem(LAST_EMAIL_KEY, address);
    } catch {
      // Storage can be off; resending then goes back through the form.
    }
    setSentTo(address);
    setPhase("done");
    timer.current = setTimeout(() => {
      setPhase("sent");
      setCountdown(RESEND_SECONDS);
      setResent(false);
      setResendError(null);
      window.history.replaceState(null, "", withSignupSource("/sign-in?sent=1", source));
      moveFocus.current = true;
    }, SENT_MS);
  }

  async function resend() {
    if (!sentTo || countdown > 0) return;
    setCountdown(RESEND_SECONDS);
    setResent(false);
    setResendError(null);
    const failed = await post(sentTo);
    if (failed) setResendError(messages[failed]);
    else setResent(true);
  }

  function backToForm(event: React.MouseEvent<HTMLAnchorElement>) {
    event.preventDefault();
    clearTimeout(timer.current);
    setPhase("form");
    setCountdown(0);
    setResent(false);
    setProblem(null);
    setServerError(null);
    if (sentTo) setEmail(sentTo);
    window.history.replaceState(null, "", signInPath);
    moveFocus.current = true;
  }

  return (
    <div className="w-full max-w-[460px] animate-card-in rounded-[28px] border border-border bg-card p-2.5 shadow-auth-card">
      <SheetsTile sent={phase === "done" || sent} />

      <div className="grid px-6.5 pt-6.5 pb-6 short:pt-5 short:pb-5 max-sm:px-4">
        <section
          aria-hidden={sent}
          inert={sent}
          className={cn(
            "col-start-1 row-start-1",
            sent
              ? "invisible -translate-y-2.5 opacity-0 transition-[opacity,translate,visibility] duration-300 ease-soft"
              : "visible transition-[opacity,translate] duration-500 ease-spring",
          )}
        >
          <Rise delay={200}>
            <h1 className="font-display text-[40px] leading-[1.05] font-extrabold tracking-[-0.035em] short:text-[34px]">
              Sign in
            </h1>
          </Rise>
          <Rise delay={260}>
            <p className="mt-2.5 mb-6 text-base leading-normal text-muted-foreground short:mt-2 short:mb-5">
              New here? Signing in creates your account.
            </p>
          </Rise>

          {alert ? (
            <div
              data-slot="alert"
              role="alert"
              className="mb-5 rounded-xl border border-destructive/30 bg-destructive/5 px-3.5 py-2.5 text-sm leading-snug text-destructive"
            >
              {alert}
            </div>
          ) : null}

          <Rise delay={320}>
            <form
              method="post"
              action="/sign-in/email"
              noValidate={scripted}
              data-ready={scripted ? "" : undefined}
              onSubmit={onSubmit}
            >
              {source ? <input type="hidden" name="from" value={source} /> : null}
              {oauthQuery ? <input type="hidden" name="oauth_query" value={oauthQuery} /> : null}
              <EmailField
                email={email}
                error={error}
                valid={valid}
                busy={busy}
                suggestion={suggestion}
                hint={hint}
                inputRef={inputRef}
                fieldRef={fieldRef}
                onChange={(v) => {
                  setEmail(v);
                  setSuggestion(null);
                  setServerError(null);
                  if (problem) setProblem(emailProblem(v));
                }}
                onBlur={() => {
                  if (!problem) setSuggestion(suggestEmail(email));
                }}
                onPickSuggestion={() => {
                  if (suggestion) setEmail(suggestion);
                  setSuggestion(null);
                  inputRef.current?.focus();
                }}
              />

              <PrimaryButton phase={phase} ready={valid && phase === "form"} />
            </form>
          </Rise>

          <Rise delay={440}>
            <div
              aria-hidden
              className="my-5.5 flex items-center gap-4 text-[0.8125rem] text-subtle-foreground short:my-4"
            >
              <span className="h-px flex-1 bg-border" />
              or
              <span className="h-px flex-1 bg-border" />
            </div>
          </Rise>

          <Rise delay={500}>
            <form method="post" action="/sign-in/google" onSubmit={() => setGoogle(true)}>
              {source ? <input type="hidden" name="from" value={source} /> : null}
              {oauthQuery ? <input type="hidden" name="oauth_query" value={oauthQuery} /> : null}
              <button
                type="submit"
                disabled={google}
                aria-busy={google}
                className="flex h-[52px] w-full cursor-pointer items-center justify-center gap-3 rounded-xl border border-border bg-card text-base font-semibold text-foreground shadow-xs transition-[border-color,box-shadow,scale] duration-200 ease-soft outline-none hover:border-input hover:shadow-md focus-visible:outline-2 focus-visible:outline-offset-3 focus-visible:outline-ring active:scale-[0.985] disabled:cursor-progress"
              >
                {google ? (
                  <>
                    <LoaderCircleIcon aria-hidden className="size-[18px] animate-spin" />
                    Opening Google…
                  </>
                ) : (
                  <>
                    <GoogleG />
                    Continue with Google
                  </>
                )}
              </button>
            </form>
          </Rise>

          <Rise delay={560}>
            <p className="mt-5 text-center text-[0.8125rem] leading-normal text-muted-foreground short:mt-4">
              By continuing, you agree to the Terms and Privacy Policy.
            </p>
          </Rise>
        </section>

        <SentPane
          sent={sent}
          sentTo={sentTo}
          minutes={minutes}
          countdown={countdown}
          resent={resent}
          resendError={resendError}
          signInPath={signInPath}
          headingRef={sentHeadingRef}
          onResend={resend}
          onBack={scripted ? backToForm : undefined}
        />
      </div>
    </div>
  );
}
