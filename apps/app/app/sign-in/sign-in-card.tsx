"use client";

import { type SignupSource, withSignupSource } from "@papertwig/core/badge";
import { EMAIL_PROBLEMS, emailProblem, suggestEmail } from "@papertwig/core/email-hint";
import { withOAuthQuery } from "@papertwig/core/mcp";
import { linkWaitText } from "@papertwig/core/sign-in-links";
import { cn } from "@papertwig/ui/lib/utils";
import { TornBand } from "@papertwig/ui/torn-card";
import { LoaderCircleIcon } from "lucide-react";
import Link from "next/link";
import { useCallback, useEffect, useRef, useState } from "react";
import { GoogleG } from "./auth-shell";
import { type Phase, PrimaryButton } from "./card-parts";
import { EmailField } from "./email-field";
import { SentPane } from "./sent-pane";
import { useSentLinks } from "./use-sent-links";

const SENT_MS = 750;

const policy =
  "rounded-sm text-foreground underline decoration-foreground/30 underline-offset-3 outline-none hover:decoration-foreground focus-visible:ring-2 focus-visible:ring-ring focus-visible:ring-offset-2";

export type SendError = "email" | "rate" | "send";

// The sign-in card (owner's sign-in design, Phase 5b). Without JavaScript both forms are
// plain posts and the email route redirects back here with ?sent=1 or ?error=. With it,
// the email form posts with fetch, the button turns green ("Link sent") and the same card
// shows "Check your inbox" with the address, which never goes into a URL.
export function SignInCard({
  source,
  oauthQuery,
  connecting,
  initialSent,
  initialError,
  alert,
  linkFailed,
  messages,
  minutes,
}: {
  source: SignupSource | null;
  /** An AI app's signed sign-in request (Phase 8b), sent with both forms so it continues. */
  oauthQuery: string | null;
  /** That app's host, once its request is checked. */
  connecting: string | null;
  initialSent: boolean;
  initialError: string | null;
  alert: string | null;
  /** A sign-in link was expired or used: fill in the address it went to. */
  linkFailed: boolean;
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
  const { countdown, restore, record, waitFor, pause } = useSentLinks();
  const [resent, setResent] = useState(false);
  const [askedAgain, setAskedAgain] = useState(false);
  const [resendError, setResendError] = useState<string | null>(null);
  const [google, setGoogle] = useState(false);
  const inputRef = useRef<HTMLInputElement>(null);
  const fieldRef = useRef<HTMLDivElement>(null);
  const sentHeadingRef = useRef<HTMLHeadingElement>(null);
  const timer = useRef<ReturnType<typeof setTimeout>>(undefined);
  // Set when the panes swap by a person's action; focus follows once the new pane is no
  // longer inert (after React renders it), not on a page that opens already sent.
  const moveFocus = useRef(false);
  // The address already questioned ("Did you mean…?"): sending it again sends it as typed.
  const questioned = useRef<string | null>(null);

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
    if (initialSent) setSentTo(restore());
    if (linkFailed && !typed) setEmail(restore() ?? "");
    // A page restored from the back-forward cache gets its buttons back.
    const onPageShow = () => setGoogle(false);
    window.addEventListener("pageshow", onPageShow);
    return () => {
      window.removeEventListener("pageshow", onPageShow);
      clearTimeout(timer.current);
    };
  }, [initialSent, linkFailed, restore]);

  useEffect(() => {
    if (!moveFocus.current) return;
    moveFocus.current = false;
    if (phase === "sent") sentHeadingRef.current?.focus();
    if (phase === "form") {
      inputRef.current?.focus();
      inputRef.current?.select();
    }
  }, [phase]);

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
    const meant = suggestEmail(address);
    if (meant && questioned.current !== address) {
      questioned.current = address;
      setSuggestion(meant);
      shake();
      return;
    }
    setSuggestion(null);
    // Past the limit the server sends nothing and does not say so; a short wait still sends.
    const wait = waitFor(address);
    if (wait >= 60) {
      setServerError(`${linkWaitText(wait)}.`);
      shake();
      return;
    }
    setServerError(null);
    setPhase("sending");
    const failed = await post(address);
    if (failed) {
      setPhase("form");
      setServerError(messages[failed]);
      shake();
      return;
    }
    record(address);
    setSentTo(address);
    setAskedAgain(false);
    setPhase("done");
    timer.current = setTimeout(() => {
      setPhase("sent");
      setResent(false);
      setResendError(null);
      window.history.replaceState(
        null,
        "",
        withOAuthQuery(withSignupSource("/sign-in?sent=1", source), oauthQuery),
      );
      moveFocus.current = true;
    }, SENT_MS);
  }

  async function resend() {
    if (!sentTo || countdown > 0) return;
    pause(Date.now() + 30_000);
    setResent(false);
    setResendError(null);
    const failed = await post(sentTo);
    setAskedAgain(true);
    if (failed) {
      setResendError(messages[failed]);
      return;
    }
    record(sentTo);
    setResent(true);
  }

  function backToForm(event: React.MouseEvent<HTMLAnchorElement>) {
    event.preventDefault();
    clearTimeout(timer.current);
    setPhase("form");
    setResent(false);
    setProblem(null);
    setServerError(null);
    if (sentTo) setEmail(sentTo);
    window.history.replaceState(null, "", signInPath);
    moveFocus.current = true;
  }

  return (
    <div className="torn-card">
      <TornBand word="hello" after="sent" turned={phase === "done" || sent} />

      <div className="grid px-10 pt-3.5 pb-8 short:pt-2 short:pb-5.5 max-sm:px-6 tiny:pb-4.5">
        <section
          aria-hidden={sent}
          inert={sent}
          className={cn(
            "col-start-1 row-start-1 min-w-0",
            // Sent, the form gives up its height, so the card closes around the message.
            sent
              ? "invisible h-0 overflow-hidden -translate-y-2.5 opacity-0 transition-[opacity,translate,visibility] duration-300 ease-soft"
              : "visible transition-[opacity,translate] duration-500 ease-spring",
          )}
        >
          <h1 className="font-display text-[34px] leading-[1.05] font-[750] tracking-[-0.03em] tiny:text-[30px]">
            Sign in
          </h1>
          <p className="mt-2 mb-6 text-[0.9375rem] leading-normal text-pretty text-muted-foreground short:mb-4 tiny:mb-3">
            {connecting ? (
              <>
                Sign in to connect{" "}
                <strong className="font-semibold break-words text-foreground">{connecting}</strong>{" "}
                to Papertwig.{" "}
              </>
            ) : null}
            We’ll email you a link, so there’s no password.{" "}
            <span className="block">New here? It creates your account too.</span>
          </p>

          {alert ? (
            <div
              data-slot="alert"
              role="alert"
              className="mb-5 rounded-sm border border-destructive/30 bg-destructive/5 px-3.5 py-2.5 text-sm leading-snug text-destructive"
            >
              {alert}
            </div>
          ) : null}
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
          <div
            aria-hidden
            className="my-4 flex items-center gap-4 text-[0.8125rem] text-subtle-foreground short:my-3"
          >
            <span className="h-px flex-1 bg-border" />
            or
            <span className="h-px flex-1 bg-border" />
          </div>
          <form method="post" action="/sign-in/google" onSubmit={() => setGoogle(true)}>
            {source ? <input type="hidden" name="from" value={source} /> : null}
            {oauthQuery ? <input type="hidden" name="oauth_query" value={oauthQuery} /> : null}
            <button
              type="submit"
              disabled={google}
              aria-busy={google}
              className="flex h-12 w-full cursor-pointer items-center justify-center gap-3 rounded-sm border border-foreground/26 bg-card text-base font-semibold text-foreground transition-[border-color,scale] duration-200 ease-soft outline-none hover:border-foreground short:h-11.5 focus-visible:outline-2 focus-visible:outline-solid focus-visible:outline-offset-3 focus-visible:outline-ring active:scale-[0.985] disabled:cursor-progress"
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
          <p className="mt-4.5 text-center text-[0.8125rem] leading-normal text-pretty text-muted-foreground short:mt-3.5">
            By continuing, you agree to the{" "}
            <Link href="/terms" className={policy}>
              Terms
            </Link>{" "}
            and{" "}
            <Link href="/privacy" className={policy}>
              Privacy Policy
            </Link>
            .
          </p>
        </section>

        <SentPane
          sent={sent}
          sentTo={sentTo}
          minutes={minutes}
          countdown={countdown}
          resent={resent}
          resendError={resendError}
          askedAgain={askedAgain}
          signInPath={signInPath}
          headingRef={sentHeadingRef}
          onResend={resend}
          onBack={scripted ? backToForm : undefined}
        />
      </div>
    </div>
  );
}
