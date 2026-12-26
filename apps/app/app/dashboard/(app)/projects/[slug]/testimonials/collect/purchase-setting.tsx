"use client";

import {
  PAYMENT_PROVIDER_NAMES,
  PAYMENT_REFUSED_DAYS,
  type PaymentProvider,
} from "@papertwig/core/purchase";
import type { PaymentConnection } from "@papertwig/db/payment-connection";
import { Button } from "@papertwig/ui/components/button";
import {
  Dialog,
  DialogClose,
  DialogContent,
  DialogDescription,
  DialogFooter,
  DialogHeader,
  DialogTitle,
} from "@papertwig/ui/components/dialog";
import { Input } from "@papertwig/ui/components/input";
import { Sheet, SheetContent, SheetTitle } from "@papertwig/ui/components/sheet";
import { ArrowUpRightIcon } from "lucide-react";
import { useActionState, useId, useState, useTransition } from "react";
import { SettingRow } from "../../../../../(builder)/forms/[formId]/builder/setting-row";
import { UpgradeTag } from "../../../../../(builder)/forms/[formId]/builder/upgrade-tag";
import { FormError } from "../../../../../form-error";
import type { FormState } from "../../../../../form-state";
import { initialState } from "../../../../../form-state";
import { LocalTime } from "../../../../../local-time";
import { connectPaymentsAction, disconnectPaymentsAction } from "./payment-actions";

const KEYS_PAGE: Record<PaymentProvider, string> = {
  stripe: "https://dashboard.stripe.com/apikeys",
};
const DAY = 24 * 3600_000;

/**
 * "Verified purchase" (Phase 10; core purchase.ts): connected, the page asks customers for the
 * email they paid with. The owner connects; members see whether it is.
 */
export function PurchaseSetting({
  projectId,
  allowed,
  owner,
  connection,
}: {
  projectId: string;
  /** The plan has it. */
  allowed: boolean;
  owner: boolean;
  connection: PaymentConnection | null;
}) {
  const [connecting, setConnecting] = useState(false);
  const [leaving, setLeaving] = useState(false);
  const name = PAYMENT_PROVIDER_NAMES[connection?.provider ?? "stripe"];
  const note = connection
    ? "Your page asks for the email they paid with."
    : "Marks testimonials from people who paid you.";
  return (
    <SettingRow
      label="Verified purchase"
      note={!allowed || owner || connection ? note : `${note} Only the owner can connect Stripe.`}
      tag={allowed ? null : <UpgradeTag feature="verified purchase" />}
      control={
        allowed && owner && !connection ? (
          <Button size="sm" variant="outline" onClick={() => setConnecting(true)}>
            Connect Stripe
          </Button>
        ) : null
      }
    >
      {connection ? (
        <div className="grid gap-2">
          <div className="flex min-h-9 flex-wrap items-center gap-x-2 gap-y-1.5 text-sm">
            <span className="mr-auto">
              {name}{" "}
              <span className="font-mono text-[0.8125rem] text-muted-foreground">
                …{connection.keyEnd}
              </span>
            </span>
            {owner && allowed ? (
              <Button size="sm" variant="outline" onClick={() => setConnecting(true)}>
                Replace
              </Button>
            ) : null}
            {owner ? (
              <Button size="sm" variant="ghost" onClick={() => setLeaving(true)}>
                Disconnect
              </Button>
            ) : null}
          </div>
          {connection.refusedAt ? (
            <p role="alert" className="text-[0.8125rem] font-medium text-destructive">
              {name} no longer accepts this key. Without a new one the marks go on{" "}
              <LocalTime
                at={new Date(connection.refusedAt.getTime() + PAYMENT_REFUSED_DAYS * DAY)}
                show="day"
              />
              .
            </p>
          ) : null}
        </div>
      ) : null}
      <Sheet open={connecting} onOpenChange={setConnecting}>
        <SheetContent className="gap-6 overflow-y-auto p-6 data-[side=right]:w-full data-[side=right]:sm:max-w-lg">
          <SheetTitle className="pr-8 text-lg font-semibold">Connect Stripe</SheetTitle>
          <StripeKey projectId={projectId} onDone={() => setConnecting(false)} />
        </SheetContent>
      </Sheet>
      <Disconnect
        projectId={projectId}
        name={name}
        open={leaving}
        onClose={() => setLeaving(false)}
      />
    </SettingRow>
  );
}

/** How to make a key that only reads, and the box to paste it in. */
function StripeKey({ projectId, onDone }: { projectId: string; onDone: () => void }) {
  const id = useId();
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
    <form action={action} noValidate className="grid gap-6 text-sm">
      <input type="hidden" name="projectId" value={projectId} />
      <input type="hidden" name="provider" value="stripe" />
      <ol className="m-0 list-decimal space-y-3 pl-5 leading-relaxed marker:text-muted-foreground">
        <li>
          Open{" "}
          <a
            href={KEYS_PAGE.stripe}
            target="_blank"
            rel="noopener noreferrer"
            className="inline-flex items-center gap-0.5 rounded-sm font-medium underline underline-offset-4 outline-none focus-visible:ring-2 focus-visible:ring-ring"
          >
            API keys in Stripe
            <ArrowUpRightIcon aria-hidden className="size-3.5" />
            <span className="sr-only">(opens in a new tab)</span>
          </a>{" "}
          and create a restricted key.
        </li>
        <li>
          Set <b className="font-medium">Customers</b>, <b className="font-medium">Charges</b> and{" "}
          <b className="font-medium">Checkout Sessions</b> to Read. Leave the rest at None.
        </li>
        <li>Create the key and paste it here.</li>
      </ol>
      <div className="grid gap-1.5">
        <label htmlFor={id} className="text-[0.8125rem] font-medium">
          Restricted key
        </label>
        <Input
          id={id}
          name="key"
          value={key}
          onChange={(e) => setKey(e.currentTarget.value)}
          placeholder="rk_live_…"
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
          A restricted key set to Read can’t move money. We store it encrypted and never show it
          again.
        </p>
      </div>
      <Button type="submit" className="justify-self-start" disabled={pending || !key.trim()}>
        {pending ? "Checking…" : "Connect"}
      </Button>
    </form>
  );
}

function Disconnect({
  projectId,
  name,
  open,
  onClose,
}: {
  projectId: string;
  name: string;
  open: boolean;
  onClose: () => void;
}) {
  const [error, setError] = useState<string>();
  const [pending, start] = useTransition();
  const go = () =>
    start(async () => {
      setError(undefined);
      const result = await disconnectPaymentsAction(projectId).catch(() => null);
      if (result?.status === "done") onClose();
      else setError(result?.message ?? "That did not work. Try again.");
    });
  return (
    <Dialog open={open} onOpenChange={(on) => (on ? null : onClose())}>
      <DialogContent>
        <DialogHeader>
          <DialogTitle>Disconnect {name}?</DialogTitle>
          <DialogDescription>
            The “Verified purchase” marks come off your testimonials and walls. They return if you
            connect again.
          </DialogDescription>
        </DialogHeader>
        <FormError message={error} />
        <DialogFooter>
          <DialogClose render={<Button variant="outline" />}>Cancel</DialogClose>
          <Button variant="destructive" disabled={pending} onClick={go}>
            {pending ? "Disconnecting…" : "Disconnect"}
          </Button>
        </DialogFooter>
      </DialogContent>
    </Dialog>
  );
}
