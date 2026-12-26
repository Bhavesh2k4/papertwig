"use client";

import { PAYMENT_PROVIDER_NAMES, PAYMENT_REFUSED_DAYS } from "@papertwig/core/purchase";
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
import { Sheet, SheetContent, SheetTitle } from "@papertwig/ui/components/sheet";
import { useState, useTransition } from "react";
import { SettingRow } from "../../../../../(builder)/forms/[formId]/builder/setting-row";
import { UpgradeTag } from "../../../../../(builder)/forms/[formId]/builder/upgrade-tag";
import { FormError } from "../../../../../form-error";
import { LocalTime } from "../../../../../local-time";
import { disconnectPaymentsAction } from "./payment-actions";
import { PaymentKey } from "./payment-key";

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
  const name = connection ? PAYMENT_PROVIDER_NAMES[connection.provider] : "";
  const note = connection
    ? "Your page asks for the email they paid with."
    : "Marks testimonials from people who paid you.";
  return (
    <SettingRow
      label="Verified purchase"
      note={!allowed || owner || connection ? note : `${note} Only the owner can connect payments.`}
      tag={allowed ? null : <UpgradeTag feature="verified purchase" />}
      control={
        allowed && owner && !connection ? (
          <Button size="sm" variant="outline" onClick={() => setConnecting(true)}>
            Connect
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
          <SheetTitle className="pr-8 text-lg font-semibold">Connect payments</SheetTitle>
          <PaymentKey
            projectId={projectId}
            current={connection?.provider}
            onDone={() => setConnecting(false)}
          />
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
