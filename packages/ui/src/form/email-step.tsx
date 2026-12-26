import { EMAIL_CODE_DIGITS } from "@papertwig/core/form-rules";
import { Input } from "@papertwig/ui/components/input";
import { cn } from "@papertwig/ui/lib/utils";
import { CheckIcon } from "lucide-react";
import { type ReactNode, useEffect, useId, useRef, useState } from "react";
import { GoogleButton, OrLine } from "../google-button";
import { lineInput } from "./stage";

const link =
  "rounded-sm font-medium text-foreground underline underline-offset-4 outline-none focus-visible:ring-2 focus-visible:ring-ring disabled:opacity-60 pointer-coarse:py-2";

/** "Did you mean ada@gmail.com?" under an email that looks mistyped. */
export function EmailTypo({ email, onFix }: { email: string; onFix: () => void }) {
  return (
    <p role="status" className="mt-3 text-sm text-muted-foreground centred:text-center">
      Did you mean{" "}
      <button type="button" onClick={onFix} className={cn(link, "break-all")}>
        {email}
      </button>
      ? If not, carry on.
    </p>
  );
}

/** Under an email that must be confirmed: what OK will do, then that it is done. */
export function EmailHint({ proved }: { proved: boolean }) {
  return (
    <p
      role="status"
      className={cn(
        "mt-3 flex items-center gap-1.5 text-sm centred:justify-center",
        proved ? "font-medium" : "text-muted-foreground",
      )}
    >
      {proved ? <CheckIcon aria-hidden className="size-4" /> : null}
      {proved ? "Email confirmed" : "We’ll email you a code to confirm it."}
    </p>
  );
}

/** The other way to confirm an email: Google says whose it is, with no code. */
export function EmailGoogle({ onPress }: { onPress: () => Promise<void> }) {
  return (
    <div className="mt-2 grid gap-4 @xl:max-w-xs centred:mx-auto centred:w-full">
      <OrLine />
      <GoogleButton onPress={onPress} />
    </div>
  );
}

/** The box for the code emailed to `email`. OK checks it. */
export function EmailCode({
  email,
  code,
  problem,
  note,
  onCode,
  onAgain,
}: {
  email: string;
  code: string;
  problem: string;
  note?: ReactNode;
  onCode: (code: string) => void;
  /** Sends a new code; false when it failed, which `problem` then says. */
  onAgain: () => Promise<boolean>;
}) {
  const id = useId();
  const box = useRef<HTMLInputElement>(null);
  const [again, setAgain] = useState<"idle" | "sending" | "sent">("idle");
  // On opening, and again after a wrong code.
  // biome-ignore lint/correctness/useExhaustiveDependencies: runs when the problem changes
  useEffect(() => box.current?.focus(), [problem]);
  return (
    <div className="mt-6 grid justify-items-start gap-1 centred:justify-items-center centred:text-center">
      <label htmlFor={id} className="text-[0.9375rem] text-muted-foreground">
        Enter the {EMAIL_CODE_DIGITS}-digit code we sent to{" "}
        <span className="font-medium break-all text-foreground">{email}</span>
      </label>
      <Input
        ref={box}
        id={id}
        inputMode="numeric"
        autoComplete="one-time-code"
        className={cn(lineInput, "w-44 tracking-[0.3em] tabular-nums")}
        value={code}
        onChange={(e) => onCode(e.target.value)}
        aria-invalid={problem ? true : undefined}
        aria-describedby={problem ? `${id}-problem` : undefined}
      />
      <p
        id={`${id}-problem`}
        role="alert"
        className="mt-2 text-sm font-medium text-destructive empty:hidden"
      >
        {problem}
      </p>
      <p className="mt-2 text-sm text-muted-foreground">
        {note ?? (
          <>
            Not there? Check spam, or{" "}
            <button
              type="button"
              disabled={again === "sending"}
              className={link}
              onClick={async () => {
                setAgain("sending");
                setAgain((await onAgain()) ? "sent" : "idle");
                box.current?.focus();
              }}
            >
              send a new code
            </button>
            .
          </>
        )}
        <span role="status">{again === "sent" ? " New code sent." : ""}</span>
      </p>
    </div>
  );
}
