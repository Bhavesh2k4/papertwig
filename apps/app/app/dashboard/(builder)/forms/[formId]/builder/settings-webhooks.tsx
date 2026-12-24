"use client";

import { WEBHOOK_ERRORS } from "@papertwig/core/webhook-rules";
import { buttonVariants } from "@papertwig/ui/components/button";
import { Switch } from "@papertwig/ui/components/switch";
import { cn } from "@papertwig/ui/lib/utils";
import { PlusIcon } from "lucide-react";
import Link from "next/link";
import { useId, useState } from "react";
import { setWebhookFormAction } from "../actions";
import { HelpTip } from "./controls";
import { Tag } from "./upgrade-tag";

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
};

const MANAGE = "/dashboard/settings/webhooks";

// The lines meet 28px down each box, the middle of its first two lines. Beside the form's box
// there is room for 80px of line; under it, on a narrow screen, the branches are 24px.
const line = "absolute border-input";

// Settings › Webhooks (owner's pick, 2026-12-25): this form's responses wired to each of the
// workspace's webhooks, with a switch for whether it receives them. A solid line sends, a dashed
// one does not. Adding, secrets and the delivery log stay on the workspace's Webhooks page, where
// the plan's limit is counted.
export function WebhookSettings({
  formId,
  name,
  webhooks: { endpoints, canManage },
}: {
  formId: string;
  name: string;
  webhooks: FormWebhooks;
}) {
  const id = useId();
  const some = endpoints.length > 0;
  return (
    <section
      aria-labelledby={id}
      className="overflow-hidden rounded-sm border border-border bg-background"
    >
      <div className="flex min-h-12 items-center gap-1.5 border-b border-border py-1.5 pr-3 pl-5">
        <h3 id={id} className="text-sm font-semibold">
          Webhooks
        </h3>
        <HelpTip label="Webhooks">
          Sends each new response to your own server or another app, as it comes in.
        </HelpTip>
        {canManage ? (
          <Link
            href={MANAGE}
            className={cn(
              buttonVariants({ variant: "ghost", size: "sm" }),
              "ml-auto px-2 text-[0.8125rem]",
            )}
          >
            {some ? null : <PlusIcon aria-hidden />}
            {some ? "Manage webhooks" : "Add webhook"}
          </Link>
        ) : null}
      </div>
      <div className="grid gap-x-20 gap-y-6 p-6 @max-3xl:px-4 @3xl:grid-cols-[200px_minmax(0,1fr)]">
        <div className="self-start rounded-sm border border-border bg-card px-4 py-3">
          <span className="block text-sm font-medium">New response</span>
          <span className="block truncate text-xs text-muted-foreground">{name}</span>
        </div>
        <div className="relative @max-3xl:ml-6">
          <span
            aria-hidden
            className={cn(
              line,
              "top-[28px] -left-20 border-t @max-3xl:hidden",
              some ? "w-[41px]" : "w-20 border-dashed",
            )}
          />
          <span
            aria-hidden
            className={cn(line, "-top-6 -left-[23px] h-[52px] border-l @3xl:hidden")}
          />
          {some ? (
            <ul className="grid gap-3">
              {endpoints.map((w) => (
                <WebhookRow key={w.id} formId={formId} webhook={w} canManage={canManage} />
              ))}
            </ul>
          ) : (
            <div className="relative rounded-sm border border-dashed border-input px-4 py-3">
              <span
                aria-hidden
                className={cn(line, "top-[27px] -left-6 w-6 border-t border-dashed @3xl:hidden")}
              />
              <p className="text-sm font-medium">No webhooks yet</p>
              <p className="text-[0.8125rem] text-muted-foreground">
                Send each new response to a spreadsheet, a CRM, a chat or your own server.
              </p>
            </div>
          )}
        </div>
      </div>
      {canManage ? null : (
        <p className="border-t border-border px-5 py-3 text-[0.8125rem] text-muted-foreground">
          {WEBHOOK_ERRORS.notAllowed}
        </p>
      )}
    </section>
  );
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
  const { host, path } = partsOf(current.url);
  const paused = current.on && !current.sending;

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
    <li className="group relative grid gap-1 rounded-sm border border-border bg-card px-4 py-3">
      <span
        aria-hidden
        className={cn(
          line,
          "top-[27px] -left-10 w-10 border-t @max-3xl:-left-6 @max-3xl:w-6",
          current.on && current.sending ? "border-foreground" : "border-dashed",
        )}
      />
      {/* Down to the next one. */}
      <span
        aria-hidden
        className={cn(
          line,
          "top-[27px] -bottom-[41px] -left-10 border-l group-last:hidden @max-3xl:-left-6",
        )}
      />
      <div className="grid grid-cols-[minmax(0,1fr)_auto_auto] items-center gap-x-3 gap-y-2">
        <label htmlFor={id} className="min-w-0">
          <span className="block text-sm font-medium break-all">{host}</span>
          <span className="block font-mono text-xs break-all text-muted-foreground">{path}</span>
        </label>
        {current.allForms ? (
          <span className="flex items-center gap-1.5 @max-3xl:col-start-1 @max-3xl:row-start-2">
            <Tag>All forms</Tag>
            <HelpTip label={`all forms, ${host}`}>
              This webhook sends every form. Turn it off here and it keeps your other forms, but not
              ones you add later.
            </HelpTip>
          </span>
        ) : null}
        <Switch
          id={id}
          aria-label={current.url}
          aria-describedby={paused ? `${id}-paused` : undefined}
          className="col-start-3 row-start-1"
          checked={current.on}
          disabled={!canManage || busy}
          onCheckedChange={(c) => void change(c)}
        />
      </div>
      {paused ? (
        <p id={`${id}-paused`} className="text-[0.8125rem] text-muted-foreground">
          Not sending: it is switched off for the workspace, or over your plan’s webhooks.
        </p>
      ) : null}
      {error ? (
        <p role="alert" className="text-xs font-medium text-destructive">
          {error}
        </p>
      ) : null}
    </li>
  );
}

/** The address in two lines: whose it is, then the rest. */
function partsOf(url: string): { host: string; path: string } {
  try {
    const u = new URL(url);
    return { host: u.host, path: u.pathname + u.search };
  } catch {
    return { host: url, path: "" };
  }
}
