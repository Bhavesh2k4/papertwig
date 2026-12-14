"use client";

import { WEBHOOK_ERRORS } from "@papertwig/core/webhook-rules";
import { Switch } from "@papertwig/ui/components/switch";
import Link from "next/link";
import { useId, useState } from "react";
import { setWebhookFormAction } from "../actions";
import { SettingsCard } from "./controls";

/** One of the workspace's webhooks, as this form sees it. */
export type FormWebhook = {
  id: string;
  url: string;
  allForms: boolean;
  /** It receives this form's responses. */
  on: boolean;
  /** Turned on and within the plan's webhooks; otherwise nothing is sent. */
  sending: boolean;
};

export type FormWebhooks = {
  endpoints: FormWebhook[];
  /** Only the workspace owner changes webhooks. */
  canManage: boolean;
  /** The plan includes webhooks. */
  planHasWebhooks: boolean;
};

const MANAGE = "/dashboard/settings/webhooks";

function hint(w: FormWebhook): string {
  const which = w.allForms
    ? "Sends all forms. Turning it off here keeps your other forms; forms you add later are left out."
    : "Sends only the forms chosen for it.";
  return w.sending
    ? which
    : `${which} Nothing is sent now: it is off, or over your plan's webhooks.`;
}

function WebhookRow({
  formId,
  webhook,
  canManage,
}: {
  formId: string;
  webhook: FormWebhook;
  canManage: boolean;
}) {
  const [current, setCurrent] = useState(webhook);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const id = useId();

  const change = async (on: boolean) => {
    const before = current;
    setCurrent({ ...current, on, allForms: current.allForms && on });
    setBusy(true);
    setError(null);
    const result = await setWebhookFormAction({ id: webhook.id, formId, on }).catch(() => null);
    setBusy(false);
    if (result?.ok) return;
    setCurrent(before);
    setError(result ? result.message : WEBHOOK_ERRORS.saveFailed);
  };

  return (
    <div className="grid gap-1">
      <div className="flex min-h-9 items-center justify-between gap-3">
        <label htmlFor={id} className="min-w-0 font-mono text-[0.8125rem] break-all">
          {current.url}
        </label>
        <Switch
          id={id}
          size="xs"
          checked={current.on}
          disabled={!canManage || busy}
          onCheckedChange={(c) => void change(c)}
          aria-describedby={`${id}-hint`}
        />
      </div>
      <p id={`${id}-hint`} className="text-xs text-muted-foreground">
        {hint(current)}
      </p>
      {error ? (
        <p role="alert" className="text-xs font-medium text-destructive">
          {error}
        </p>
      ) : null}
    </div>
  );
}

// The form's Webhooks section (Phase 5b): the workspace's webhooks, each with a switch for
// whether it receives this form. Adding, secrets and the delivery log stay on the
// workspace's Webhooks page, where the plan's limit is counted.
export function WebhookSettings({ formId, webhooks }: { formId: string; webhooks: FormWebhooks }) {
  const { endpoints, canManage, planHasWebhooks } = webhooks;
  return (
    <SettingsCard
      title="Webhooks"
      action={
        <Link
          href={MANAGE}
          className="text-[0.8125rem] text-muted-foreground underline-offset-4 outline-none hover:underline focus-visible:ring-2 focus-visible:ring-ring"
        >
          Manage webhooks
        </Link>
      }
    >
      {endpoints.length === 0 ? (
        <p className="flex items-center text-sm text-muted-foreground">
          {planHasWebhooks
            ? "No webhooks yet. Add one on the Webhooks page to send each new response to your server."
            : "Webhooks come with Starter and Pro. They send each new response to your server."}
        </p>
      ) : (
        endpoints.map((w) => (
          <WebhookRow key={w.id} formId={formId} webhook={w} canManage={canManage} />
        ))
      )}
      {endpoints.length > 0 && !canManage ? (
        <p className="flex items-center text-xs text-muted-foreground">
          {WEBHOOK_ERRORS.notAllowed}
        </p>
      ) : null}
    </SettingsCard>
  );
}
