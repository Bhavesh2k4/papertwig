import { canManageWorkspace, PLANS } from "@papertwig/core";
import { DOCS_LINKS } from "@papertwig/core/docs-links";
import { STATUS_LABELS } from "@papertwig/core/feedback";
import {
  DELIVERY_ERROR_LABELS,
  DELIVERY_STATUS_LABELS,
  type DeliveryStatus,
  WEBHOOK_EVENT,
  WEBHOOK_EVENT_LABELS,
  WEBHOOK_EVENTS,
  type WebhookEventName,
} from "@papertwig/core/webhook-rules";
import { listForms } from "@papertwig/db/form";
import {
  listWebhookDeliveries,
  listWebhookEndpoints,
  type WebhookDeliveryLine,
} from "@papertwig/db/webhook";
import { listWebhookForms, type WebhookForms } from "@papertwig/db/webhook-forms";
import { Badge } from "@papertwig/ui/components/badge";
import { ChevronDownIcon, ExternalLinkIcon } from "lucide-react";
import type { Metadata } from "next";
import { redirect } from "next/navigation";
import { withWorkspace } from "@/lib/server.ts";
import { UpgradeButton } from "../../../upgrade-button";
import { Group, Row } from "../rows";
import { EventsPicker, type PickableForm } from "./events-picker";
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

// What every request carries and how it is sent (Standard Webhooks), folded away below.
const REFERENCE = [
  ["webhook-signature", "Signs the id, timestamp and body with your secret", true],
  ["webhook-id", "Same on every retry: skip one you have handled", true],
  ["webhook-timestamp", "Unix time, in seconds", true],
  ["Success", "Any 2xx within 10 s", false],
  ["Redirects", "Not followed", false],
  ["Retries", "1 min, 5 min, 30 min, 2 h, 8 h", false],
] as const;

function result(line: WebhookDeliveryLine): string {
  const label = line.lastError ? (DELIVERY_ERROR_LABELS[line.lastError] ?? line.lastError) : "";
  if (line.lastStatusCode !== null)
    return label ? `${line.lastStatusCode}: ${label}` : String(line.lastStatusCode);
  return label || "—";
}

/** Which forms an endpoint sends, in a line: all, none, or their names. */
function formsLine(choice: WebhookForms | undefined, forms: PickableForm[]): string {
  if (!choice || choice.allForms) return "all forms";
  const names = forms.filter((f) => choice.formIds.includes(f.id)).map((f) => f.name);
  if (names.length === 0) return "no forms chosen";
  return names.length <= 3
    ? names.join(", ")
    : `${names.slice(0, 3).join(", ")} and ${names.length - 3} more`;
}

/** What an endpoint receives, in a line: its events, and for responses which forms. */
function eventsLine(
  events: WebhookEventName[],
  choice: WebhookForms | undefined,
  forms: PickableForm[],
): string {
  if (events.length === WEBHOOK_EVENTS.length && (!choice || choice.allForms)) {
    return "Every event";
  }
  return events
    .map((e) =>
      e === WEBHOOK_EVENT
        ? `${WEBHOOK_EVENT_LABELS[e]} (${formsLine(choice, forms)})`
        : WEBHOOK_EVENT_LABELS[e],
    )
    .join(" · ");
}

const ABOUT: Record<WebhookEventName, string> = {
  "form.response.created": "Response",
  "feedback.idea.created": "New idea",
  "feedback.idea.status_changed": "Status",
  "feedback.comment.created": "Comment",
  "feedback.post.published": "Post",
};

const isEvent = (event: string): event is WebhookEventName =>
  (WEBHOOK_EVENTS as readonly string[]).includes(event);

/** What a delivery is about, as the log shows it: "Status: Planned → Shipped". */
function aboutLine(line: WebhookDeliveryLine): string {
  if (!isEvent(line.event)) return line.event;
  const detail = line.detail as { from?: unknown; to?: unknown } | null;
  const label = (s: unknown) =>
    typeof s === "string" && s in STATUS_LABELS
      ? STATUS_LABELS[s as keyof typeof STATUS_LABELS]
      : "?";
  return line.event === "feedback.idea.status_changed" && detail
    ? `${ABOUT[line.event]}: ${label(detail.from)} → ${label(detail.to)}`
    : ABOUT[line.event];
}

function DeliveryLog({ lines, canReplay }: { lines: WebhookDeliveryLine[]; canReplay: boolean }) {
  if (lines.length === 0) {
    return <p className="px-5 py-3.5 text-sm text-muted-foreground">No deliveries yet.</p>;
  }
  return (
    // About five lines tall; the rest (up to 50) scroll inside it, so the page stays short.
    // Focusable, so the keyboard can scroll it too.
    <ul
      aria-label="Deliveries"
      // biome-ignore lint/a11y/noNoninteractiveTabindex: a scrolling region must take focus
      tabIndex={0}
      className="max-h-[17.5rem] divide-y divide-divider overflow-y-auto outline-none focus-visible:ring-2 focus-visible:ring-ring focus-visible:ring-inset"
    >
      {lines.map((line) => (
        <li
          key={line.id}
          className="grid min-h-14 grid-cols-[auto_1fr_auto] items-center gap-x-3 gap-y-1 px-5 py-2 text-sm sm:grid-cols-[170px_160px_1fr_auto]"
        >
          <span className="col-span-2 text-[0.8125rem] text-muted-foreground tabular-nums sm:col-span-1">
            {when.format(line.createdAt)} UTC
          </span>
          <span className="row-start-2 sm:row-start-auto">
            <Badge variant={STATUS_VARIANT[line.status]}>
              {DELIVERY_STATUS_LABELS[line.status]}
            </Badge>
          </span>
          <span
            title={line.submissionId ?? line.subjectId ?? undefined}
            className="row-start-2 min-w-0 text-muted-foreground sm:row-start-auto sm:truncate"
          >
            <span className="text-foreground">{aboutLine(line)}</span> · {result(line)}
            {line.attempts > 1 ? ` · ${line.attempts} tries` : ""}
          </span>
          <span className="col-start-3 row-span-2 row-start-1 sm:col-start-auto sm:row-span-1 sm:row-start-auto">
            {canReplay && line.status !== "pending" && line.status !== "gone" ? (
              <ReplayButton id={line.id} />
            ) : null}
          </span>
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
  // Webhooks send data out, so they are the owner's (Phase 6b slice 3a): a member goes to General.
  if (!canManageWorkspace(workspace.role)) redirect("/dashboard/settings");
  const plan = PLANS[workspace.plan];
  const limit = plan.limits.webhooks;
  // The account's oldest active endpoints within the plan send; others wait (a downgrade).
  const sending = new Set(
    endpoints.filter((e) => e.active && e.olderActive < limit).map((e) => e.id),
  );

  return (
    <div className="grid gap-6">
      <Group>
        <Row
          title="Endpoints"
          description="New responses and feedback go to your server as signed POST requests."
        >
          {limit === 0 ? (
            <span className="flex items-center gap-3 text-sm text-muted-foreground">
              Starter and Pro only
              <UpgradeButton owner />
            </span>
          ) : (
            <span className="text-sm text-muted-foreground tabular-nums">
              {endpoints.length} of {limit}
            </span>
          )}
        </Row>
        {limit > 0 ? <AddWebhookForm full={endpoints.length >= limit} /> : null}
      </Group>

      {endpoints.map((e) => {
        const choice = choices.find((c) => c.endpointId === e.id);
        return (
          <section
            key={e.id}
            aria-label={`Webhook ${e.url}`}
            className="overflow-hidden rounded-xl border border-border bg-card"
          >
            <div className="flex flex-wrap items-center gap-x-4 gap-y-3 border-b border-divider px-5 py-3.5">
              <div className="grid min-w-0 flex-[1_1_260px] gap-1">
                <span className="truncate font-mono text-sm" title={e.url}>
                  {e.url}
                </span>
                <span className="flex min-w-0 items-center gap-2 text-[0.8125rem] text-muted-foreground">
                  {sending.has(e.id) ? (
                    <Badge variant="tool">Sending</Badge>
                  ) : (
                    <Badge variant="secondary">
                      {e.active ? `Not sending on ${plan.name}` : "Off"}
                    </Badge>
                  )}
                  <span data-testid="webhook-events" className="truncate">
                    {eventsLine(e.events, choice, forms)}
                  </span>
                </span>
              </div>
              <div className="flex flex-wrap items-start gap-2">
                <EventsPicker
                  id={e.id}
                  forms={forms}
                  events={e.events}
                  allForms={choice?.allForms ?? true}
                  formIds={choice?.formIds ?? []}
                />
                <EndpointActions id={e.id} active={e.active} />
              </div>
            </div>
            <DeliveryLog lines={logs.get(e.id) ?? []} canReplay={limit > 0} />
          </section>
        );
      })}

      <details className="group rounded-xl border border-border bg-card">
        <summary className="flex h-12 cursor-pointer list-none items-center justify-between gap-3 rounded-xl px-4 text-sm font-medium outline-none focus-visible:ring-2 focus-visible:ring-ring [&::-webkit-details-marker]:hidden">
          Headers and retries
          <ChevronDownIcon
            aria-hidden
            className="size-4 text-muted-foreground transition-transform group-open:rotate-180"
          />
        </summary>
        <dl className="grid gap-x-6 gap-y-1 border-t border-divider px-4 py-3.5 text-[0.8125rem] sm:grid-cols-[180px_1fr] sm:gap-y-2.5">
          {REFERENCE.map(([name, what, header]) => (
            <div key={name} className="contents">
              <dt className={header ? "font-mono" : "font-medium"}>{name}</dt>
              <dd className="text-muted-foreground tabular-nums max-sm:mb-2.5">{what}</dd>
            </div>
          ))}
        </dl>
        <p className="border-t border-divider px-4 py-3.5 text-[0.8125rem]">
          <a
            href={DOCS_LINKS.verifyWebhooks}
            target="_blank"
            rel="noopener"
            className="inline-flex items-center gap-1 font-medium underline underline-offset-4"
          >
            How to check signatures, with code
            <ExternalLinkIcon aria-hidden className="size-3.5 shrink-0" />
            <span className="sr-only">(opens in a new tab)</span>
          </a>
        </p>
      </details>
    </div>
  );
}
