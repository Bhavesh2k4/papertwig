import { timeAgo } from "@papertwig/core/dashboard";
import type { FormRow } from "@papertwig/core/overview";
import type { ActivityItem } from "@papertwig/db/overview";
import { buttonVariants } from "@papertwig/ui/components/button";
import { cn } from "@papertwig/ui/lib/utils";
import type { ToolName } from "@papertwig/ui/marks";
import { ArrowRightIcon, CheckIcon } from "lucide-react";
import Link from "next/link";
import type { ReactNode } from "react";
import { projectHref } from "../../../nav";
import { ToolTile } from "../../../tool-tile";

// The Overview's panels below its numbers (Phase 10): the project's forms compared, what
// waits for the owner, the newest things sent, and a new project's first steps.

const number = new Intl.NumberFormat("en-GB");
const row = "border-t border-divider px-[18px] py-3 text-sm";
const rowLink =
  "outline-none hover:bg-background focus-visible:ring-2 focus-visible:ring-ring focus-visible:ring-inset";

function Panel({
  title,
  aside,
  children,
}: {
  title: string;
  aside?: ReactNode;
  children: ReactNode;
}) {
  return (
    <section
      aria-label={title}
      className="min-w-0 overflow-hidden rounded-sm border border-border bg-card"
    >
      <div className="flex min-h-13 items-center justify-between gap-3 px-[18px]">
        <h2 className="text-sm font-semibold">{title}</h2>
        {aside}
      </div>
      {children}
    </section>
  );
}

const FORMS_SHOWN = 5;

/** The forms by responses, each with a bar for its share of the busiest one's, in its line's colour. */
export function FormsPanel({ slug, rows, all }: { slug: string; rows: FormRow[]; all: number }) {
  const shown = rows.slice(0, FORMS_SHOWN);
  const most = Math.max(1, ...shown.map((f) => f.responses));
  return (
    <Panel
      title="Forms"
      aside={
        all > shown.length ? (
          <Link
            href={projectHref(slug, "/forms")}
            className="rounded-sm text-xs text-muted-foreground underline-offset-4 focus-control hover:text-foreground hover:underline"
          >
            All {number.format(all)} forms
          </Link>
        ) : null
      }
    >
      {shown.length === 0 ? (
        <p className={`${row} py-6 text-muted-foreground`}>
          No form is live. Publish one to see how it does.
        </p>
      ) : (
        <table data-tool="forms" className="w-full table-fixed text-sm">
          <thead>
            <tr className="border-t border-divider text-xs text-subtle-foreground [&>th]:py-2 [&>th]:font-normal">
              <th scope="col" className="pl-[18px] text-left sm:w-1/2">
                Name
              </th>
              <th scope="col" className="px-3 text-right max-sm:hidden">
                Visits
              </th>
              <th scope="col" className="px-3 text-right max-sm:w-24">
                Responses
              </th>
              <th scope="col" className="pr-[18px] text-right max-sm:w-24">
                Completion
              </th>
            </tr>
          </thead>
          <tbody className="tabular-nums">
            {shown.map((f) => (
              <tr key={f.id} className="border-t border-divider">
                <td className="relative py-3 pr-2 pl-[18px]">
                  {f.responses > 0 ? (
                    <span
                      aria-hidden
                      className={cn(
                        "absolute inset-y-1.5 left-2 rounded-[3px]",
                        f.waitlist ? "bg-orange-100" : "bg-tool-soft",
                      )}
                      style={{ width: `calc(${(f.responses / most) * 100}% - 1rem)` }}
                    />
                  ) : null}
                  <Link
                    href={`/dashboard/forms/${f.id}/analytics`}
                    className="relative block truncate rounded-sm font-medium underline-offset-4 focus-control hover:underline"
                  >
                    {f.name}
                  </Link>
                </td>
                <td className="px-3 text-right text-muted-foreground max-sm:hidden">
                  {number.format(f.visits)}
                </td>
                <td className="px-3 text-right font-medium">{number.format(f.responses)}</td>
                <td className="pr-[18px] text-right text-muted-foreground">
                  {f.completion === null ? "—" : `${f.completion}%`}
                </td>
              </tr>
            ))}
          </tbody>
        </table>
      )}
    </Panel>
  );
}

export type Waiting = { ideas: number; testimonials: number; drafts: number };

export function WaitingPanel({ slug, waiting }: { slug: string; waiting: Waiting }) {
  const { ideas, testimonials, drafts } = waiting;
  const items: { tool: ToolName; n: number; text: string; href: string }[] = [
    {
      tool: "feedback",
      n: ideas,
      text: ideas === 1 ? "idea to approve" : "ideas to approve",
      href: `${projectHref(slug, "/feedback")}?show=pending`,
    },
    {
      tool: "testimonials",
      n: testimonials,
      text: testimonials === 1 ? "testimonial to approve" : "testimonials to approve",
      href: projectHref(slug, "/testimonials"),
    },
    {
      tool: "forms",
      n: drafts,
      text: drafts === 1 ? "draft to publish" : "drafts to publish",
      href: `${projectHref(slug, "/forms")}?status=draft`,
    },
  ];
  const open = items.filter((i) => i.n > 0);
  return (
    <Panel title="Waiting for you">
      {open.length === 0 ? (
        <p className={`${row} py-6 text-muted-foreground`}>
          Nothing. Ideas and testimonials to approve show up here.
        </p>
      ) : (
        <ul>
          {open.map((i) => (
            <li key={i.tool}>
              <Link href={i.href} className={cn(row, rowLink, "group flex items-center gap-3")}>
                <ToolTile tool={i.tool} size="md" />
                <span>
                  <b className="font-semibold tabular-nums">{number.format(i.n)}</b> {i.text}
                </span>
                <ArrowRightIcon
                  aria-hidden
                  className="ml-auto size-4 text-subtle-foreground transition-transform group-hover:translate-x-0.5"
                />
              </Link>
            </li>
          ))}
        </ul>
      )}
    </Panel>
  );
}

/** What an item says after the person's name, and where it opens. */
function said(item: ActivityItem, slug: string): { tool: ToolName; text: string; href: string } {
  switch (item.kind) {
    case "idea":
      return {
        tool: "feedback",
        text: `suggested ${item.title}`,
        href: `${projectHref(slug, "/feedback")}/${item.id}`,
      };
    case "testimonial":
      return {
        tool: "testimonials",
        text: "sent a testimonial",
        href: projectHref(slug, "/testimonials"),
      };
    default:
      return {
        tool: "forms",
        text: item.kind === "signup" ? "joined the waitlist" : `answered ${item.formName}`,
        href: `/dashboard/forms/${item.formId}/responses/${item.id}`,
      };
  }
}

export function LatestPanel({
  slug,
  items,
  now,
}: {
  slug: string;
  items: ActivityItem[];
  now: Date;
}) {
  return (
    <Panel title="Latest">
      {items.length === 0 ? (
        <p className={`${row} py-6 text-muted-foreground`}>
          Nothing yet. Responses, ideas and testimonials show up here as they come in.
        </p>
      ) : (
        <ul>
          {items.map((item) => {
            const { tool, text, href } = said(item, slug);
            return (
              <li key={item.id}>
                <Link href={href} className={cn(row, rowLink, "flex items-center gap-3")}>
                  <ToolTile tool={tool} size="md" />
                  <span className="min-w-0 wrap-anywhere sm:truncate">
                    <b className="font-semibold">{item.who ?? "Someone"}</b>{" "}
                    <span className="text-muted-foreground">{text}</span>
                  </span>
                  <span className="ml-auto shrink-0 text-xs text-subtle-foreground">
                    {timeAgo(item.createdAt, now)}
                  </span>
                </Link>
              </li>
            );
          })}
        </ul>
      )}
    </Panel>
  );
}

/** A project nobody has visited yet: what to do next, instead of a page of zeros. */
export function FirstSteps({
  slug,
  forms,
}: {
  slug: string;
  forms: { id: string; live: boolean }[];
}) {
  const live = forms.filter((f) => f.live);
  const steps = [
    {
      text: "Make a form or a waitlist",
      note: forms.length === 0 ? "It takes a minute" : `You have ${number.format(forms.length)}`,
      done: forms.length > 0,
      button: "New form",
      href: `${projectHref(slug, "/forms")}?new=1`,
    },
    {
      text: "Publish it",
      note: live.length === 0 ? "Only you can see a draft" : `${number.format(live.length)} live`,
      done: live.length > 0,
      button: "Open the draft",
      href: `/dashboard/forms/${forms[0]?.id}`,
    },
    {
      // Waited for, not done: the charts take this box's place once somebody comes.
      text: "Wait for your first visitor",
      note: "Share the link to get one",
      done: false,
      button: "Get the link",
      href: `/dashboard/forms/${live[0]?.id}?tab=share`,
    },
  ];
  const next = steps.find((s) => !s.done);
  return (
    <section
      aria-label="First steps"
      className="overflow-hidden rounded-sm border border-border bg-card"
    >
      <div className="px-[18px] py-4">
        <h2 className="text-sm font-semibold">Nobody has visited yet</h2>
        <p className="mt-0.5 text-sm text-muted-foreground">
          Share a form’s link and this page fills up by itself.
        </p>
      </div>
      <ol className="grid border-t border-divider md:grid-cols-3">
        {steps.map((s) => (
          <li
            key={s.text}
            aria-current={s === next ? "step" : undefined}
            className="border-divider px-[18px] py-4 text-sm max-md:not-first:border-t md:not-first:border-l aria-[current=step]:bg-background"
          >
            <span
              className={cn(
                "mb-3 flex size-5 items-center justify-center rounded-full border",
                s.done ? "border-success bg-success text-card" : "border-input",
              )}
            >
              {s.done ? <CheckIcon aria-hidden className="size-3" strokeWidth={3} /> : null}
            </span>
            <span className={cn("block font-medium", s.done && "text-muted-foreground")}>
              {s.text}
              {s.done ? <span className="sr-only"> (done)</span> : null}
            </span>
            <span className="block text-xs text-subtle-foreground">{s.note}</span>
            {s === next ? (
              <Link href={s.href} className={cn(buttonVariants(), "mt-3")}>
                {s.button}
              </Link>
            ) : null}
          </li>
        ))}
      </ol>
    </section>
  );
}
