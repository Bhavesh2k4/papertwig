"use client";

import {
  INVITE_MESSAGE_MAX,
  INVITES_A_DAY,
  type InviteProblems,
  parseInviteEmails,
  REMIND_AFTER_DAYS,
} from "@papertwig/core/testimonial-invite";
import { Button } from "@papertwig/ui/components/button";
import { Label } from "@papertwig/ui/components/label";
import { Sheet, SheetContent, SheetTitle } from "@papertwig/ui/components/sheet";
import { Textarea } from "@papertwig/ui/components/textarea";
import { SendIcon } from "lucide-react";
import { useId, useState, useTransition } from "react";
import { FormError } from "../../../../../form-error";
import { Permission } from "../own-testimonials";
import { inviteCustomersAction } from "./invite-actions";

type Props = {
  projectId: string;
  /** The message to start from: the last one sent, or the ready-made one. */
  message: string;
};

/** Paste customers' addresses, look over the message, send. The panel stays open after. */
export function InviteCustomers(props: Props) {
  const [open, setOpen] = useState(false);
  return (
    <>
      <Button size="sm" onClick={() => setOpen(true)}>
        <SendIcon aria-hidden /> Invite customers
      </Button>
      <Sheet open={open} onOpenChange={setOpen}>
        <SheetContent className="gap-6 overflow-y-auto p-6 data-[side=right]:w-full data-[side=right]:sm:max-w-lg">
          <SheetTitle className="pr-8 text-lg font-semibold">Invite customers</SheetTitle>
          <InviteForm {...props} />
        </SheetContent>
      </Sheet>
    </>
  );
}

const customers = (n: number) => `${n} ${n === 1 ? "customer" : "customers"}`;

function InviteForm({ projectId, message: start }: Props) {
  const id = useId();
  const [emails, setEmails] = useState("");
  const [message, setMessage] = useState(start);
  const [problems, setProblems] = useState<InviteProblems>({});
  const [failed, setFailed] = useState<string>();
  const [done, setDone] = useState("");
  // Changes after each send, so the box is ticked again for the next ones.
  const [round, setRound] = useState(0);
  const [pending, begin] = useTransition();
  const count = parseInviteEmails(emails).emails.length;

  const submit = (e: React.FormEvent<HTMLFormElement>) => {
    e.preventDefault();
    if (pending) return;
    const permission = new FormData(e.currentTarget).get("permission");
    begin(async () => {
      setDone("");
      const result = await inviteCustomersAction({
        projectId,
        emails,
        message,
        permission,
      }).catch(() => null);
      setProblems(result && !result.ok ? (result.problems ?? {}) : {});
      setFailed(
        result ? (result.ok ? undefined : result.message) : "That did not work. Try again.",
      );
      if (!result?.ok) return;
      setDone(result.message);
      setEmails("");
      setRound((n) => n + 1);
    });
  };
  const about = (field: "emails" | "message", hint: string) => {
    const problem = problems[field];
    return {
      props: {
        id: `${id}-${field}`,
        "aria-invalid": problem ? true : undefined,
        "aria-describedby": `${id}-${field}-about`,
      },
      note: (
        <p
          id={`${id}-${field}-about`}
          role={problem ? "alert" : undefined}
          className={problem ? "text-sm text-destructive" : "text-xs text-muted-foreground"}
        >
          {problem ?? hint}
        </p>
      ),
    };
  };
  const to = about(
    "emails",
    count > 0 ? customers(count) : "Separate them however you like, or paste a column.",
  );
  const words = about(
    "message",
    "The link to your page and an unsubscribe link are added below it.",
  );

  return (
    <form onSubmit={submit} noValidate className="grid gap-5" aria-label="Invite customers">
      <FormError message={failed} />
      <div className="grid gap-2">
        <Label htmlFor={to.props.id}>Email addresses</Label>
        <Textarea
          {...to.props}
          rows={5}
          value={emails}
          onChange={(e) => {
            setEmails(e.currentTarget.value);
            setDone("");
          }}
          placeholder={"ada@example.com\ngrace@example.com"}
          autoComplete="off"
          spellCheck={false}
        />
        {to.note}
      </div>
      <div className="grid gap-2">
        <Label htmlFor={words.props.id}>Message</Label>
        <Textarea
          {...words.props}
          rows={7}
          value={message}
          maxLength={INVITE_MESSAGE_MAX}
          onChange={(e) => setMessage(e.currentTarget.value)}
        />
        {words.note}
      </div>
      <Permission
        key={round}
        id={id}
        error={problems.permission}
        text="They are my customers, and I may email them."
      />
      <div className="grid gap-3">
        <div className="flex flex-wrap items-center gap-3">
          <Button type="submit" disabled={pending} aria-busy={pending}>
            {pending ? "Inviting…" : `Invite ${count > 0 ? customers(count) : "customers"}`}
          </Button>
          <p role="status" className="text-sm text-muted-foreground empty:hidden">
            {done}
          </p>
        </div>
        <p className="text-xs text-muted-foreground">
          Up to {INVITES_A_DAY} emails go out a day. Anyone who hasn’t replied after{" "}
          {REMIND_AFTER_DAYS} days gets one reminder.
        </p>
      </div>
    </form>
  );
}
