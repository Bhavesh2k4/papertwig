"use client";

import { CODE_ERRORS } from "@papertwig/core/email-code";
import { EMAIL_CODE_DIGITS } from "@papertwig/core/form-rules";
import { Button } from "@papertwig/ui/components/button";
import { Input } from "@papertwig/ui/components/input";
import { Label } from "@papertwig/ui/components/label";
import { cn } from "@papertwig/ui/lib/utils";
import { CheckIcon } from "lucide-react";
import { useEffect, useRef, useState } from "react";
import { EmailCode } from "./form/email-step";
import { linePart } from "./form/stage";
import { GoogleButton } from "./google-button";

/** Proves an email, by a code sent to it or by Google; a refusal says why. */
export type PageCodes = {
  send: (email: string) => Promise<{ ok: true; id: string } | { ok: false; message: string }>;
  check: (id: string, code: string) => Promise<{ ok: true } | { ok: false; message: string }>;
  /** The message is empty when they just closed Google's window. */
  google: () => Promise<{ ok: true; id: string; email: string } | { ok: false; message: string }>;
};

/**
 * The email a customer paid with (core purchase.ts), asked where the project's payments are
 * connected. Nothing is sent with the form until the code emailed to it is typed in, or Google
 * says it is theirs: that proof's id goes along in `emailId`. The dashboard's preview passes no
 * `codes`.
 */
export function CollectEmail({
  id,
  project,
  problem,
  codes,
  invited,
}: {
  /** Starts the field's id. */
  id: string;
  project: string;
  problem?: string | undefined;
  codes?: PageCodes;
  /** The address whose own link opened the page (core testimonial-invite.ts): it needs no code. */
  invited?: string | undefined;
}) {
  const [typed, setTyped] = useState(invited ?? "");
  const [trusted, setTrusted] = useState(invited);
  const [sent, setSent] = useState<{ email: string; id: string } | null>(null);
  const [done, setDone] = useState(false);
  const [code, setCode] = useState("");
  const [sending, setSending] = useState(false);
  const [refused, setRefused] = useState("");
  const [wrong, setWrong] = useState("");
  // Typed, or filled in by the browser, before the page's script ran.
  const box = useRef<HTMLInputElement>(null);
  useEffect(() => setTyped(box.current?.value ?? ""), []);
  // The server no longer takes this confirmation: start over.
  useEffect(() => {
    if (!problem) return;
    setTrusted(undefined);
    setDone((was) => {
      if (was) setSent(null);
      return false;
    });
  }, [problem]);

  const email = typed.trim();
  const waiting = sent !== null && sent.email === email && !done;
  const byCode = sent !== null && sent.email === email && done;
  const confirmed = byCode || (email !== "" && email.toLowerCase() === trusted);
  const error = refused || (confirmed || waiting ? "" : problem) || "";

  /** What went wrong, or "". */
  const send = async (): Promise<string> => {
    if (!codes) return "";
    const result = await codes.send(email);
    if (!result.ok) return result.message;
    setSent({ email, id: result.id });
    setDone(false);
    setCode("");
    setWrong("");
    return "";
  };
  const first = async () => {
    if (!email || sending) return;
    setSending(true);
    setRefused(await send());
    setSending(false);
  };
  const google = async () => {
    if (!codes) return;
    const result = await codes.google();
    if (!result.ok) return setRefused(result.message);
    setTyped(result.email);
    setSent({ email: result.email, id: result.id });
    setDone(true);
    setRefused("");
  };
  const type = async (value: string) => {
    const next = value.replace(/\D/g, "").slice(0, EMAIL_CODE_DIGITS);
    setCode(next);
    setWrong("");
    if (!codes || !sent || next.length < EMAIL_CODE_DIGITS || next === code) return;
    const result = await codes.check(sent.id, next);
    if (result.ok) return setDone(true);
    setCode("");
    setWrong(result.message || CODE_ERRORS.wrong);
  };

  return (
    <div className="grid gap-2">
      <Label htmlFor={`${id}-email`} className="text-question centred:justify-center">
        Email you paid with <span className="font-normal text-muted-foreground">(optional)</span>
      </Label>
      <Input
        ref={box}
        id={`${id}-email`}
        name="email"
        type="email"
        maxLength={320}
        autoComplete="email"
        className={cn(linePart, "centred:text-center")}
        value={typed}
        onChange={(e) => {
          setTyped(e.target.value);
          setRefused("");
        }}
        onKeyDown={(e) => {
          if (e.key !== "Enter" || !email || confirmed || waiting) return;
          e.preventDefault();
          void first();
        }}
        aria-invalid={error ? true : undefined}
        aria-describedby={`${id}-email-${error ? "error" : "hint"}`}
      />
      <input type="hidden" name="emailId" value={byCode ? sent.id : ""} />
      {email && !confirmed ? <input type="hidden" name="emailUnproved" value="yes" /> : null}
      <p id={`${id}-email-hint`} className="text-xs text-muted-foreground">
        Shows that you’re a real customer. Only {project} sees it.
      </p>
      {error ? (
        <p id={`${id}-email-error`} role="alert" className="text-sm font-medium text-destructive">
          {error}
        </p>
      ) : null}
      {waiting || confirmed ? null : (
        <div className="mt-1 flex flex-wrap gap-2 centred:justify-center">
          {email ? (
            <Button
              type="button"
              variant="outline"
              className="min-h-11"
              disabled={sending}
              onClick={() => void first()}
            >
              {sending ? "Sending…" : "Send code"}
            </Button>
          ) : null}
          <GoogleButton onPress={google} disabled={sending} />
        </div>
      )}
      {waiting ? (
        <EmailCode
          email={email}
          code={code}
          problem={wrong}
          onCode={(value) => void type(value)}
          onAgain={async () => {
            const failed = await send();
            if (failed) setWrong(failed);
            return !failed;
          }}
        />
      ) : null}
      <p
        role="status"
        className="flex items-center gap-1.5 text-sm font-medium empty:hidden centred:justify-center"
      >
        {confirmed ? (
          <>
            <CheckIcon aria-hidden className="size-4" /> Email confirmed
          </>
        ) : null}
      </p>
    </div>
  );
}
