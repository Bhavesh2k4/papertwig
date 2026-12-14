import { canManageWorkspace, PLANS } from "@papertwig/core";
import {
  DELIVERY_ERROR_LABELS,
  DELIVERY_STATUS_LABELS,
  type DeliveryStatus,
} from "@papertwig/core/webhook-rules";
import { listForms } from "@papertwig/db/form";
import {
  listWebhookDeliveries,
  listWebhookEndpoints,
  type WebhookDeliveryLine,
} from "@papertwig/db/webhook";
import { listWebhookForms, type WebhookForms } from "@papertwig/db/webhook-forms";
import { Alert, AlertDescription } from "@papertwig/ui/components/alert";
import { Badge } from "@papertwig/ui/components/badge";
import { ArrowLeftIcon } from "lucide-react";
import type { Metadata } from "next";
import Link from "next/link";
import { withWorkspace } from "@/lib/server.ts";
import { FormsPicker, type PickableForm } from "./forms-picker";
import { AddWebhookForm, EndpointActions, ReplayButton } from "./webhook-forms";

export const metadata: Metadata = { title: "Webhooks" };
export const dynamic = "force-dynamic";

const when = new Intl.DateTimeFormat("en-GB", {
  dateStyle: "medium",
  timeStyle: "short",
  timeZone: "UTC",
});

const STATUS_VARIANT: Record<DeliveryStatus, "secondary" | "tool" | "destructive" | "highlight"> = {
  pending: "highlight",
  delivered: "tool",
  failed: "destructive",
  gone: "secondary",
  skipped: "secondary",
};

function result(line: WebhookDeliveryLine): string {
  const label = line.lastError ? (DELIVERY_ERROR_LABELS[line.lastError] ?? line.lastError) : "";
  if (line.lastStatusCode !== null)
    return label ? `${line.lastStatusCode}: ${label}` : String(line.lastStatusCode);
  return label || "—";
}

/** Which forms an endpoint sends, in a line: all, none, or their names. */
function formsLine(choice: WebhookForms | undefined, forms: PickableForm[]): string {
  if (!choice || choice.allForms) return "All forms";
  const names = forms.filter((f) => choice.formIds.includes(f.id)).map((f) => f.name);
  if (names.length === 0) return "No forms chosen, so nothing is sent";
  return names.length <= 3
    ? names.join(", ")
    : `${names.slice(0, 3).join(", ")} and ${names.length - 3} more`;
}

function DeliveryLog({ lines, canReplay }: { lines: WebhookDeliveryLine[]; canReplay: boolean }) {
  if (lines.length === 0) {
    return (
      <p className="px-5 py-4 text-sm text-muted-foreground">
        No deliveries yet. Each new response shows up here.
      </p>
    );
  }
  return (
    <ul aria-label="Deliveries" className="divide-y divide-divider">
      {lines.map((line) => (
        <li
          key={line.id}
          className="grid gap-x-4 gap-y-1 px-5 py-3 text-sm sm:grid-cols-[170px_120px_1fr_auto] sm:items-center"
        >
          <span className="tabular-nums text-muted-foreground">
            {when.format(line.createdAt)} UTC
          </span>
          <span>
            <Badge variant={STATUS_VARIANT[line.status]}>
              {DELIVERY_STATUS_LABELS[line.status]}
            </Badge>
          </span>
          <span className="min-w-0 text-muted-foreground">
            {result(line)}
            {line.attempts > 1 ? ` · ${line.attempts} tries` : ""}
            <span className="block truncate font-mono text-xs text-subtle-foreground">
              Response {line.submissionId}
            </span>
          </span>
          {canReplay && line.status !== "pending" && line.status !== "gone" ? (
            <ReplayButton id={line.id} />
          ) : (
            <span />
          )}
        </li>
      ))}
    </ul>
  );
}

export default async function WebhooksPage() {
  const { workspace, endpoints, logs, choices, forms } = await withWorkspace(
    async ({ db, workspace }) => {
      const endpoints = await listWebhookEndpoints(workspace.id, db);
      const logs = await listWebhookDeliveries(
        workspace.id,
        db,
        endpoints.map((e) => e.id),
      );
      const choices = await listWebhookForms(workspace.id, db);
      const forms: PickableForm[] = (await listForms(workspace.id, db))
        .map((f) => ({ id: f.id, name: f.name, projectName: f.projectName }))
        .sort((a, b) => a.name.localeCompare(b.name));
      return { workspace, endpoints, logs, choices, forms };
    },
  );
  const manage = canManageWorkspace(workspace.role);
  const plan = PLANS[workspace.plan];
  const limit = plan.limits.webhooks;
  // The oldest active endpoints within the plan send; others wait (a downgrade).
  const sending = new Set(
    endpoints
      .filter((e) => e.active)
      .slice(0, limit)
      .map((e) => e.id),
  );

  return (
    <div className="grid gap-6">
      <Link
        href="/dashboard/settings"
        className="inline-flex w-fit items-center gap-1 text-sm text-muted-foreground underline-offset-4 hover:underline"
      >
        <ArrowLeftIcon aria-hidden className="size-4" /> Settings
      </Link>
      <div className="grid gap-1.5">
        <h2 className="flex items-baseline gap-3 font-display text-2xl leading-[1.1] font-extrabold tracking-[-0.035em]">
          Webhooks
          {limit > 0 ? (
            <span className="font-sans text-[0.8125rem] font-normal tracking-normal text-subtle-foreground tabular-nums">
              {endpoints.length} of {limit}
            </span>
          ) : null}
        </h2>
        <p className="max-w-prose text-sm text-muted-foreground">
          Each new response to your forms and waitlists is sent to your server as a signed POST with
          the answers as JSON. A webhook sends all forms, or only those you choose.
        </p>
      </div>

      {limit === 0 ? (
        <Alert variant="tool">
          <AlertDescription>
            Webhooks come with Starter and Pro. {plan.name} includes none.
          </AlertDescription>
        </Alert>
      ) : null}
      {!manage ? (
        <Alert>
          <AlertDescription>Only the workspace owner can change webhooks.</AlertDescription>
        </Alert>
      ) : null}

      {manage && limit > 0 ? <AddWebhookForm full={endpoints.length >= limit} /> : null}

      {endpoints.map((e) => {
        const choice = choices.find((c) => c.endpointId === e.id);
        return (
          <section
            key={e.id}
            aria-label={`Webhook ${e.url}`}
            className="overflow-hidden rounded-xl border border-border bg-card"
          >
            <div className="flex flex-wrap items-center gap-x-4 gap-y-3 border-b border-divider px-5 py-4">
              <div className="grid min-w-0 flex-[1_1_280px] gap-1">
                <span className="font-mono text-sm break-all">{e.url}</span>
                <span>
                  {sending.has(e.id) ? (
                    <Badge variant="tool">Sending</Badge>
                  ) : (
                    <Badge variant="secondary">
                      {e.active ? `Not sending on ${plan.name}` : "Off"}
                    </Badge>
                  )}
                </span>
              </div>
              {manage ? <EndpointActions id={e.id} active={e.active} /> : null}
            </div>
            <div className="flex flex-wrap items-center gap-x-4 gap-y-2 border-b border-divider px-5 py-3 text-sm">
              <p className="min-w-0 flex-[1_1_240px]">
                <span className="text-muted-foreground">Forms: </span>
                <span data-testid="webhook-forms">{formsLine(choice, forms)}</span>
              </p>
              {manage ? (
                <FormsPicker
                  id={e.id}
                  forms={forms}
                  allForms={choice?.allForms ?? true}
                  formIds={choice?.formIds ?? []}
                />
              ) : null}
            </div>
            <DeliveryLog lines={logs.get(e.id) ?? []} canReplay={manage && limit > 0} />
          </section>
        );
      })}

      <section className="grid gap-2 rounded-xl border border-border bg-card px-5 py-4 text-sm">
        <h2 className="font-semibold">Checking a webhook</h2>
        <p className="text-muted-foreground">
          Each request carries <code>webhook-id</code>, <code>webhook-timestamp</code> and{" "}
          <code>webhook-signature</code> headers in the Standard Webhooks format. Check the
          signature with your secret before you trust the body, and ignore a <code>webhook-id</code>{" "}
          you have already handled: a delivery can arrive more than once. Answer with any 2xx status
          within 10 seconds. Failed deliveries are tried again after 1, 5 and 30 minutes, then 2 and
          8 hours. Redirects are not followed.
        </p>
      </section>
    </div>
  );
}
