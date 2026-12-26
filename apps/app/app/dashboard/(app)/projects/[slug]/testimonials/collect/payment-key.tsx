"use client";

import {
  PAYMENT_PROVIDER_NAMES,
  PAYMENT_PROVIDERS,
  type PaymentProvider,
} from "@papertwig/core/purchase";
import { Button } from "@papertwig/ui/components/button";
import { Input } from "@papertwig/ui/components/input";
import { ArrowUpRightIcon } from "lucide-react";
import { type ReactNode, useActionState, useId, useState } from "react";
import type { FormState } from "../../../../../form-state";
import { initialState } from "../../../../../form-state";
import { Segments } from "../walls/wall-segments";
import { connectPaymentsAction } from "./payment-actions";

const B = ({ children }: { children: ReactNode }) => <b className="font-medium">{children}</b>;

/** How to make a key that only reads, in each provider's own words for its buttons. */
const HOW: Record<
  PaymentProvider,
  { page: string; link: string; next: string; set: ReactNode; field: string; starts: string }
> = {
  stripe: {
    page: "https://dashboard.stripe.com/apikeys",
    link: "API keys in Stripe",
    next: "and create a restricted key.",
    set: (
      <>
        Set <B>Customers</B>, <B>Charges</B> and <B>Checkout Sessions</B> to Read. Leave the rest at
        None.
      </>
    ),
    field: "Restricted key",
    starts: "rk_live_…",
  },
  dodo: {
    page: "https://app.dodopayments.com",
    link: "Dodo Payments",
    next: "and go to Developer, API Keys, Create API key.",
    set: (
      <>
        Set <B>Customers</B> and <B>Payments</B> to Read and the rest to None. Choose{" "}
        <B>No expiry</B>.
      </>
    ),
    field: "API key",
    starts: "dodo_live_…",
  },
};

/** Which provider, how to make a key there, and the box to paste it in. */
export function PaymentKey({
  projectId,
  current,
  onDone,
}: {
  projectId: string;
  /** The one connected now, if any. */
  current: PaymentProvider | undefined;
  onDone: () => void;
}) {
  const [provider, setProvider] = useState<PaymentProvider>(current ?? "stripe");
  return (
    <div className="grid gap-6 text-sm">
      <Segments
        label="Payment provider"
        options={PAYMENT_PROVIDERS.map((value) => ({ value, name: PAYMENT_PROVIDER_NAMES[value] }))}
        value={provider}
        onChange={setProvider}
      />
      {/* Another provider starts afresh: its own key, and no error left from the last. */}
      <KeyForm key={provider} projectId={projectId} provider={provider} onDone={onDone} />
    </div>
  );
}

function KeyForm({
  projectId,
  provider,
  onDone,
}: {
  projectId: string;
  provider: PaymentProvider;
  onDone: () => void;
}) {
  const id = useId();
  const how = HOW[provider];
  const [key, setKey] = useState("");
  const [state, action, pending] = useActionState(async (prev: FormState, form: FormData) => {
    const next = await connectPaymentsAction(prev, form).catch(
      (): FormState => ({ status: "error", message: "That did not work. Try again." }),
    );
    if (next.status === "done") onDone();
    return next;
  }, initialState);
  const error = state.status === "error" ? state.message : undefined;
  return (
    <form action={action} noValidate className="grid gap-6">
      <input type="hidden" name="projectId" value={projectId} />
      <input type="hidden" name="provider" value={provider} />
      <ol className="m-0 list-decimal space-y-3 pl-5 leading-relaxed marker:text-muted-foreground">
        <li>
          Open{" "}
          <a
            href={how.page}
            target="_blank"
            rel="noopener noreferrer"
            className="inline-flex items-center gap-0.5 rounded-sm font-medium underline underline-offset-4 outline-none focus-visible:ring-2 focus-visible:ring-ring"
          >
            {how.link}
            <ArrowUpRightIcon aria-hidden className="size-3.5" />
            <span className="sr-only">(opens in a new tab)</span>
          </a>{" "}
          {how.next}
        </li>
        <li>{how.set}</li>
        <li>Create the key and paste it here.</li>
      </ol>
      <div className="grid gap-1.5">
        <label htmlFor={id} className="text-[0.8125rem] font-medium">
          {how.field}
        </label>
        <Input
          id={id}
          name="key"
          value={key}
          onChange={(e) => setKey(e.currentTarget.value)}
          placeholder={how.starts}
          autoComplete="off"
          spellCheck={false}
          maxLength={300}
          className="font-mono text-[0.8125rem]"
          aria-invalid={error ? true : undefined}
          aria-describedby={error ? `${id}-error` : `${id}-hint`}
        />
        {error ? (
          <p id={`${id}-error`} role="alert" className="font-medium text-destructive">
            {error}
          </p>
        ) : null}
        <p id={`${id}-hint`} className="text-[0.8125rem] text-muted-foreground">
          A key set only to Read can’t move money. We store it encrypted and never show it again.
        </p>
      </div>
      <Button type="submit" className="justify-self-start" disabled={pending || !key.trim()}>
        {pending ? "Checking…" : "Connect"}
      </Button>
    </form>
  );
}
