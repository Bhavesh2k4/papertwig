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
import { Badge } from "@papertwig/ui/components/badge";
import type { Metadata } from "next";
import { withWorkspace } from "@/lib/server.ts";
import { UpgradeButton } from "../../../upgrade-button";
import { Group, Row } from "../rows";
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

// The Standard Webhooks headers on every request, and how delivery behaves.
const HEADERS = [
  ["webhook-signature", "Signs the id, timestamp and body. Check it with your secret."],
  ["webhook-id", "Unique per message. Ignore one you have already handled."],
  ["webhook-timestamp", "Unix time, in seconds"],
] as const;
const DELIVERY = [
  ["Success", "Any 2xx within 10 s"],
  ["Redirects", "Not followed"],
  ["Retries", "1 min, 5 min, 30 min, 2 h, 8 h"],
] as const;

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
      <Group>
        <Row
          title="Endpoints"
          description="Each new response goes to your server as a signed POST, from all forms or only those you choose."
        >
          {limit === 0 ? (
            <span className="flex items-center gap-3 text-sm text-muted-foreground">
              Starter and Pro only
              <UpgradeButton />
            </span>
          ) : (
            <span className="text-sm text-muted-foreground tabular-nums">
              {endpoints.length} of {limit}
            </span>
          )}
        </Row>
        {!manage ? (
          <Row title="Only the workspace owner can change webhooks." />
        ) : limit > 0 ? (
          <AddWebhookForm full={endpoints.length >= limit} />
        ) : null}
      </Group>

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

      <Group label="Headers">
        {HEADERS.map(([name, what]) => (
          <Row key={name} title={<code className="font-mono text-[0.8125rem]">{name}</code>}>
            <span className="text-sm text-muted-foreground">{what}</span>
          </Row>
        ))}
      </Group>

      <Group label="Delivery">
        {DELIVERY.map(([name, what]) => (
          <Row key={name} title={name}>
            <span className="text-sm text-muted-foreground tabular-nums">{what}</span>
          </Row>
        ))}
      </Group>
    </div>
  );
}
