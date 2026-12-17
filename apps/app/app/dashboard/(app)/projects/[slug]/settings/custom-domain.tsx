import { CLAIM_DAYS, type DomainStatus, ownershipRecord } from "@papertwig/core/custom-domain";
import { timeAgo } from "@papertwig/core/dashboard";
import type { Domain } from "@papertwig/db/custom-domain";
import { Badge } from "@papertwig/ui/components/badge";
import { buttonVariants } from "@papertwig/ui/components/button";
import Link from "next/link";
import { CopyButton } from "../../../../copy-button";
import { UpgradeButton } from "../../../../upgrade-button";
import { Group, Row } from "../../../settings/rows";
import { AddDomainForm, CheckNow, Reconnect, RemoveDomain } from "../../domain-forms";

// A project's custom domain on its Settings (Phase 6 slice 6; core custom-domain.ts): add
// one, the two DNS records to make, what the last check found, and Check now, Reconnect
// and Remove. A server component; the buttons are client forms (domain-forms.tsx).

const STATUS: Record<
  DomainStatus,
  { label: string; variant: "secondary" | "highlight" | "tool" | "outline" }
> = {
  pending: { label: "Waiting for DNS", variant: "secondary" },
  connecting: { label: "Connecting", variant: "highlight" },
  active: { label: "Live", variant: "tool" },
  paused: { label: "Paused", variant: "outline" },
};

/** What the last check found, in words; null when there is nothing to say. */
function detailText(domain: Domain): string | null {
  if (domain.detail === "taken") return "Another Papertwig account proved this domain first.";
  if (domain.detail === "dns_failed")
    return "We couldn’t look up its DNS just now. We’ll try again.";
  if (domain.status === "pending" && domain.checkedAt) return "The TXT record isn’t there yet.";
  if (domain.status === "connecting" && domain.detail) {
    return `Waiting for the CNAME record and the certificate (Cloudflare: ${domain.detail}).`;
  }
  return null;
}

export type DomainSlots = {
  /** Domains the plan allows, extras included, and how many are connected (not paused). */
  allowance: number;
  connected: number;
  planName: string;
  projectLocked: boolean;
  /** The plan sells extra domains and they are on sale (Pro). */
  sellsExtras: boolean;
  /** Where the CNAME points in this environment (lib/server.ts customDomainTarget). */
  target: string;
};

export function CustomDomainGroup({
  projectId,
  domain,
  slots,
  now,
}: {
  projectId: string;
  domain: Domain | null;
  slots: DomainSlots;
  now: Date;
}) {
  if (!domain) {
    let blocked: string | null = null;
    let buyMore = false;
    if (slots.projectLocked) blocked = "This project is locked on your plan.";
    else if (slots.allowance === 0) blocked = `${slots.planName} doesn’t include custom domains.`;
    else if (slots.connected >= slots.allowance) {
      blocked = `Your plan’s ${slots.allowance === 1 ? "custom domain is" : `${slots.allowance} custom domains are`} in use.`;
      buyMore = slots.sellsExtras;
      if (buyMore) blocked += " Add another on the Plan page.";
    }
    return (
      <Group label="Custom domain">
        {blocked ? (
          <Row
            title="Use your own address"
            description={`Put this project’s pages on a subdomain you own, such as forms.example.com. ${blocked}`}
          >
            {buyMore ? (
              <Link href="/dashboard/settings/plan" className={buttonVariants({ size: "sm" })}>
                Add a domain
              </Link>
            ) : (
              <UpgradeButton owner />
            )}
          </Row>
        ) : (
          <AddDomainForm projectId={projectId} />
        )}
      </Group>
    );
  }

  const status = STATUS[domain.status];
  const detail = detailText(domain);
  const txt = ownershipRecord(domain.hostname, domain.token);
  const waiting = domain.status === "pending" || domain.status === "connecting";
  return (
    <Group label="Custom domain">
      <Row
        title={
          <span className="flex flex-wrap items-center gap-2">
            <span className="font-mono text-[0.8125rem] break-all">{domain.hostname}</span>
            <Badge variant={status.variant}>{status.label}</Badge>
          </span>
        }
        description={
          domain.status === "active" ? (
            <a
              href={`https://${domain.hostname}`}
              target="_blank"
              rel="noreferrer"
              className="underline-offset-4 hover:underline"
            >
              Open https://{domain.hostname}
              <span className="sr-only"> (opens in a new tab)</span>
            </a>
          ) : domain.status === "paused" ? (
            "Off while your plan has no room for it. Nothing was deleted: upgrade, or free a slot, then Reconnect."
          ) : (
            [
              detail,
              domain.checkedAt ? `Checked ${timeAgo(domain.checkedAt, now).toLowerCase()}.` : null,
            ]
              .filter(Boolean)
              .join(" ") || "Checking soon."
          )
        }
      >
        <div className="flex flex-wrap items-start justify-end gap-2">
          {domain.status === "paused" ? (
            <Reconnect projectId={projectId} />
          ) : (
            <CheckNow projectId={projectId} />
          )}
          <RemoveDomain projectId={projectId} hostname={domain.hostname} />
        </div>
      </Row>
      {waiting ? (
        <div className="grid gap-3 px-4 py-3">
          <p className="text-[0.8125rem] text-muted-foreground">
            Add these two records where you manage DNS for {domain.hostname}. We check every few
            minutes; a domain not connected within {CLAIM_DAYS} days is removed.
          </p>
          <div className="overflow-x-auto">
            <table className="w-full min-w-[32rem] text-left text-[0.8125rem]">
              <caption className="sr-only">DNS records for {domain.hostname}</caption>
              <thead className="text-muted-foreground">
                <tr>
                  <th scope="col" className="py-1.5 pr-4 font-medium">
                    Type
                  </th>
                  <th scope="col" className="py-1.5 pr-4 font-medium">
                    Name
                  </th>
                  <th scope="col" className="py-1.5 font-medium">
                    Value
                  </th>
                </tr>
              </thead>
              <tbody className="font-mono">
                <DnsRow type="TXT" name={txt.name} value={txt.value} />
                <DnsRow type="CNAME" name={domain.hostname} value={slots.target} />
              </tbody>
            </table>
          </div>
          <p className="text-xs text-muted-foreground">
            The TXT record proves the domain is yours; keep it. If your DNS is on Cloudflare, set
            the CNAME to “DNS only”.
          </p>
        </div>
      ) : null}
    </Group>
  );
}

function DnsRow({ type, name, value }: { type: string; name: string; value: string }) {
  return (
    <tr className="border-t border-divider align-top">
      <td className="py-2 pr-4">{type}</td>
      <td className="py-2 pr-4">
        <span className="inline-flex items-center gap-0.5 break-all">
          {name}
          <CopyButton value={name} label={`Copy ${type} name`} />
        </span>
      </td>
      <td className="py-2">
        <span className="inline-flex items-center gap-0.5 break-all">
          {value}
          <CopyButton value={value} label={`Copy ${type} value`} />
        </span>
      </td>
    </tr>
  );
}
