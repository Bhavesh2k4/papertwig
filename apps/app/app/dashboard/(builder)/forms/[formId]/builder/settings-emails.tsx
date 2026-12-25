"use client";

import type { FormDefinition } from "@papertwig/core";
import { settingsOf } from "@papertwig/core/form-access";
import { setSettings } from "@papertwig/core/form-edit";
import type { FormKind } from "@papertwig/core/form-templates";
import { hasFeature, PLANS, type PlanKey } from "@papertwig/core/plans";
import { Switch } from "@papertwig/ui/components/switch";
import { cn } from "@papertwig/ui/lib/utils";
import { lazy, Suspense, useId } from "react";
import { count } from "@/lib/plan-compare.ts";
import type { Edit } from "./builder";
import type { EmailPeople } from "./thank-you-email";
import { UpgradeTag } from "./upgrade-tag";

const ThankYouEmail = lazy(() => import("./thank-you-email"));

type Props = {
  draft: FormDefinition;
  edit: Edit;
  plan: PlanKey;
  kind: FormKind;
  name: string;
  people: EmailPeople;
};
type ThankYou = ReturnType<typeof settingsOf>["thankYou"];
/** An email the form sends, as a row; without `set` it always goes out. */
type Mail = {
  key: string;
  /** The switch's full name, for screen readers. */
  label?: string;
  title: string;
  note: string;
  on: boolean;
  disabled?: boolean;
  /** What a paid plan would let them do, when this one does not. */
  upgrade?: string;
  set?: (on: boolean) => void;
};

// Settings › Emails (Phase 10; owner's pick, 2026-12-25): what goes to the team on the left,
// what goes to the person answering on the right, with the ones that always go out; the
// thank-you's own text under both, once it is on. The email on
// every response and the thank-you are on paid plans; what is set stays after a downgrade,
// unused. Both stop past 100 responses to the form in an hour, and the owner's past the plan's
// responses for the month. A waitlist sends its confirmation, so it has no thank-you.
export function EmailSettings(props: Props) {
  const id = useId();
  const { team, visitors } = mails(props);
  const sides = [
    { title: "Team", list: team },
    { title: "Visitors", list: visitors },
  ];
  const { draft, edit, plan, kind } = props;
  const writes =
    kind !== "waitlist" && hasFeature(plan, "thankYouEmail") && settingsOf(draft).thankYou.on;
  return (
    <>
      <div className="grid overflow-hidden rounded-sm border border-border bg-card @3xl:grid-cols-2">
        {sides.map(({ title, list }, k) => (
          <section
            key={title}
            aria-labelledby={`${id}-${k}`}
            className={cn(k > 0 && "border-border @max-3xl:border-t @3xl:border-l")}
          >
            <h3
              id={`${id}-${k}`}
              className="border-b border-border bg-background px-5 py-3 text-sm font-semibold"
            >
              {title}
            </h3>
            {list.map((m) => (
              <div key={m.key} className="border-border px-5 py-4 not-last:border-b">
                <MailRow mail={m} id={`${id}-${m.key}`} />
              </div>
            ))}
          </section>
        ))}
      </div>
      {writes ? (
        <Suspense
          fallback={
            <div
              role="status"
              className="grid h-96 place-items-center rounded-sm border border-border bg-card text-[0.8125rem] text-muted-foreground"
            >
              Loading the email
            </div>
          }
        >
          <ThankYouEmail
            {...props.people}
            name={props.name}
            draft={draft}
            set={(patch) => setThanks(edit, patch)}
          />
        </Suspense>
      ) : null}
    </>
  );
}

function setThanks(edit: Edit, patch: Partial<ThankYou>) {
  edit((d) => {
    const next = { ...settingsOf(d).thankYou, ...patch };
    const kept = Object.fromEntries(Object.entries(next).filter(([, v]) => v !== undefined));
    return setSettings(d, { thankYou: Object.keys(kept).length > 0 ? kept : undefined });
  });
}

function MailRow({ mail, id }: { mail: Mail; id: string }) {
  return (
    <div className="grid gap-1">
      <div className="flex items-center gap-2">
        <span className="text-sm font-medium">{mail.title}</span>
        {mail.upgrade ? <UpgradeTag feature={mail.upgrade} /> : null}
        <span className="ml-auto">
          {mail.set ? (
            <Switch
              size="xs"
              aria-label={mail.label}
              aria-describedby={id}
              checked={mail.on}
              disabled={mail.disabled}
              onCheckedChange={mail.set}
              className="rounded-sm [&_span]:rounded-[3px]"
            />
          ) : (
            <span className="text-xs whitespace-nowrap text-subtle-foreground">Always on</span>
          )}
        </span>
      </div>
      <p id={id} className="text-[0.8125rem] text-muted-foreground">
        {mail.note}
      </p>
    </div>
  );
}

function mails({ draft, edit, plan, kind }: Props): { team: Mail[]; visitors: Mail[] } {
  const s = settingsOf(draft);
  const alert = hasFeature(plan, "responseAlert");
  const thanks = hasFeature(plan, "thankYouEmail");
  const emails = draft.questions.filter((q) => q.type === "email");
  const waitlist = kind === "waitlist";
  const one = waitlist ? "signup" : "response";
  return {
    team: [
      {
        key: "every",
        label: `Email the owner on every ${one}`,
        title: `Every ${one}`,
        note: alert
          ? `To the workspace's owner, up to ${count(PLANS[plan].limits.responses)} a month.`
          : "To the workspace's owner.",
        on: alert && s.notify,
        disabled: !alert,
        upgrade: alert ? undefined : `emails on every ${one}`,
        set: (on) => edit((d) => setSettings(d, { notify: on || undefined })),
      },
      {
        key: "daily",
        title: "Daily summary",
        note: "To the owner and members, with the total from all your forms.",
        on: true,
      },
    ],
    visitors: [
      waitlist
        ? {
            key: "confirm",
            title: "Confirmation",
            note: "Asks them to confirm their email, then shows their place in line.",
            on: true,
          }
        : {
            key: "thanks",
            label: "Thank-you email to the responder",
            title: "Thank you",
            note: !thanks
              ? "Sent when they submit."
              : emails.length === 0
                ? s.anonymous
                  ? "Not on an anonymous form: it has no Email question to send to."
                  : "Add an Email question in Build first: it goes to that answer."
                : "Sent when they submit, once a day at most.",
            on: thanks && s.thankYou.on === true,
            disabled: !thanks || (emails.length === 0 && !s.thankYou.on),
            upgrade: thanks ? undefined : "the thank-you email",
            set: (on) => setThanks(edit, { on: on || undefined }),
          },
    ],
  };
}
