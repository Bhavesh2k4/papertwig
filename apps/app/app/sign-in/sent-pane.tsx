import { cn } from "@papertwig/ui/lib/utils";
import { CheckIcon, CircleAlertIcon } from "lucide-react";

// "Check your inbox", in the sign-in card once a link is sent (owner's sign-in design).
// The address comes from this tab's sessionStorage or the form, never from the URL; on a
// page loaded with ?sent=1 without it (no JavaScript, another tab) it says "your inbox"
// and "Send it again" goes back to the form.
export function SentPane({
  sent,
  sentTo,
  minutes,
  countdown,
  resent,
  resendError,
  signInPath,
  headingRef,
  onResend,
  onBack,
}: {
  sent: boolean;
  sentTo: string | null;
  minutes: number;
  countdown: number;
  resent: boolean;
  resendError: string | null;
  signInPath: string;
  headingRef: React.Ref<HTMLHeadingElement>;
  onResend: () => void;
  onBack: ((event: React.MouseEvent<HTMLAnchorElement>) => void) | undefined;
}) {
  return (
    <section
      aria-hidden={!sent}
      inert={!sent}
      aria-live="polite"
      className={cn(
        "col-start-1 row-start-1 self-start",
        sent
          ? "visible transition-[opacity,translate] delay-100 duration-600 ease-spring"
          : "invisible translate-y-3.5 opacity-0 transition-[opacity,translate,visibility] duration-300 ease-soft",
      )}
    >
      <span className="inline-flex h-6.5 items-center gap-1.5 rounded-full bg-success-soft px-2.5 text-xs font-semibold tracking-[0.06em] text-success uppercase">
        <CheckIcon aria-hidden className="size-3" strokeWidth={3} />
        Link sent
      </span>
      <h1
        ref={headingRef}
        tabIndex={-1}
        className="mt-4 font-display text-[40px] leading-[1.05] font-extrabold tracking-[-0.035em] outline-none short:text-[34px]"
      >
        Check your inbox
      </h1>
      <p className="mt-3 text-base leading-[1.55] text-muted-foreground">
        We sent a sign-in link to{" "}
        {sentTo ? (
          <strong className="font-semibold break-all text-foreground">{sentTo}</strong>
        ) : (
          "your inbox"
        )}
        . Open it on this device within {minutes} minutes.
      </p>
      <div className="mt-6 flex items-center justify-between gap-3 rounded-[14px] border border-border bg-muted/60 py-2.5 pr-2.5 pl-4 short:mt-5">
        <span className="text-sm text-muted-foreground">Didn’t get it? Check spam, or</span>
        {sentTo ? (
          <button
            type="button"
            onClick={onResend}
            disabled={countdown > 0}
            className="h-9 shrink-0 cursor-pointer rounded-lg border border-border bg-card px-3.5 text-sm font-semibold text-foreground tabular-nums transition-[border-color,scale] duration-300 ease-spring outline-none hover:border-input focus-visible:outline-2 focus-visible:outline-offset-3 focus-visible:outline-ring active:scale-97 disabled:cursor-default disabled:bg-muted disabled:text-muted-foreground disabled:hover:border-border"
          >
            {countdown > 0 ? `Resend in 0:${String(countdown).padStart(2, "0")}` : "Resend link"}
          </button>
        ) : (
          <a
            href={signInPath}
            className="flex h-9 shrink-0 items-center rounded-lg border border-border bg-card px-3.5 text-sm font-semibold text-foreground outline-none hover:border-input focus-visible:outline-2 focus-visible:outline-offset-3 focus-visible:outline-ring"
          >
            Send it again
          </a>
        )}
      </div>
      <div
        className={cn(
          "mt-2.5 flex h-5 items-center gap-1.5 text-[0.84375rem] font-medium transition-[opacity,translate] duration-400 ease-spring",
          resendError ? "text-destructive" : "text-success",
          resent || resendError ? "opacity-100" : "-translate-y-1 opacity-0",
        )}
      >
        {resendError ? (
          <>
            <CircleAlertIcon aria-hidden className="size-3.5" />
            {resendError}
          </>
        ) : (
          <>
            <CheckIcon aria-hidden className="size-3.5" strokeWidth={3} />A fresh link is on its
            way.
          </>
        )}
      </div>
      <a
        href={signInPath}
        onClick={onBack}
        className="mt-4 inline-block rounded-sm text-[0.9375rem] font-semibold text-foreground underline decoration-foreground/30 underline-offset-4 outline-none hover:decoration-foreground focus-visible:ring-2 focus-visible:ring-ring focus-visible:ring-offset-3"
      >
        Use a different email
      </a>
    </section>
  );
}
