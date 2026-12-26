"use client";

import { THEME_PRESETS } from "@papertwig/core/form-look";
import {
  COLLECT_ASKS,
  COLLECT_FIELD_LIMITS,
  COLLECT_WORDS,
  type CollectAsk,
  type CollectPage,
  collectConsent,
  collectLook,
  collectPageOf,
} from "@papertwig/core/testimonial-collect";
import type { PaymentConnection } from "@papertwig/db/payment-connection";
import { CollectEmail } from "@papertwig/ui/collect-email";
import {
  CollectBadge,
  CollectFields,
  CollectPaper,
  CollectSend,
  CollectWords,
} from "@papertwig/ui/collect-page";
import { Input } from "@papertwig/ui/components/input";
import { Switch } from "@papertwig/ui/components/switch";
import { Textarea } from "@papertwig/ui/components/textarea";
import { cn } from "@papertwig/ui/lib/utils";
import { useId, useState } from "react";
import { ThemeTile } from "../../../../../(builder)/forms/[formId]/builder/design-controls";
import { SettingRow } from "../../../../../(builder)/forms/[formId]/builder/setting-row";
import { OwnerProvider } from "../../../../../(builder)/forms/[formId]/builder/upgrade-tag";
import { saveCollectPageAction } from "../actions";
import { useSaveLast } from "../use-save-last";
import { CollectLogo } from "./collect-logo";
import { CollectStrip } from "./collect-strip";
import { PurchaseSetting } from "./purchase-setting";

const ASK_NAMES: Record<CollectAsk, string> = {
  role: "Role or company",
  photo: "Photo",
  video: "Video link",
};
const VIEWS = [
  ["form", "Form"],
  ["thanks", "Thank you"],
] as const;
type View = (typeof VIEWS)[number][0];

export type CollectEditorProps = {
  project: { id: string; name: string };
  url: string;
  open: boolean;
  page: CollectPage;
  /** The logo's file on the pages host, or null. */
  logo: string | null;
  /** The plan's: an own logo, and whether "Made with papertwig" shows. */
  logoAllowed: boolean;
  badge: boolean;
  /** Who the page asks whether a customer paid (core purchase.ts), and whether the plan has it. */
  payments: PaymentConnection | null;
  purchaseAllowed: boolean;
  owner: boolean;
};

/**
 * The page where customers leave a testimonial (owner's pick, 2026-12-26): what it says, asks
 * and looks like on the left, the page itself beside it. Everything saves by itself.
 */
export function CollectEditor({
  project,
  url,
  open,
  page: saved,
  logo: savedLogo,
  logoAllowed,
  badge,
  payments,
  purchaseAllowed,
  owner,
}: CollectEditorProps) {
  const [page, setPage] = useState(saved);
  const [logo, setLogo] = useState(savedLogo);
  const [view, setView] = useState<View>("form");
  const { status, save } = useSaveLast<CollectPage>((page) =>
    saveCollectPageAction({ projectId: project.id, page }),
  );
  const id = useId();
  const change = (part: Partial<CollectPage>) => {
    const next = { ...page, ...part };
    setPage(next);
    save(next);
  };
  const word = (key: keyof typeof COLLECT_WORDS, label: string, long = false) => (
    <Word
      label={label}
      value={page[key]}
      max={COLLECT_WORDS[key]}
      long={long}
      placeholder={long ? "" : collectPageOf(null, project.name)[key]}
      onChange={(value) => change({ [key]: value })}
    />
  );
  return (
    <OwnerProvider value={owner}>
      <div className="overflow-clip rounded-sm border border-border bg-card">
        <CollectStrip projectId={project.id} url={url} open={open} status={status} />
        <div className="grid lg:grid-cols-[400px_minmax(0,1fr)]">
          <div className="min-w-0 border-border lg:border-r">
            <SettingRow label="Words">
              {/* biome-ignore lint/a11y/noStaticElementInteractions: shows the page the field is on */}
              <div className="grid gap-3.5" onFocus={() => setView("form")}>
                {word("title", "Title")}
                {word("intro", "Intro", true)}
              </div>
            </SettingRow>
            <SettingRow label="Ask for" note="Stars, words and a name are always asked.">
              <div>
                {COLLECT_ASKS.map((ask) => (
                  <div
                    key={ask}
                    className="flex min-h-9 items-center justify-between gap-3 text-sm pointer-coarse:min-h-11"
                  >
                    <label htmlFor={`${id}-${ask}`}>{ASK_NAMES[ask]}</label>
                    <Switch
                      id={`${id}-${ask}`}
                      size="xs"
                      checked={page.asks[ask]}
                      onCheckedChange={(on) => {
                        setView("form");
                        change({ asks: { ...page.asks, [ask]: on } });
                      }}
                    />
                  </div>
                ))}
              </div>
            </SettingRow>
            <PurchaseSetting
              projectId={project.id}
              allowed={purchaseAllowed}
              owner={owner}
              connection={payments}
            />
            <SettingRow label="Thank you">
              {/* biome-ignore lint/a11y/noStaticElementInteractions: shows the page the field is on */}
              <div className="grid gap-3.5" onFocus={() => setView("thanks")}>
                {word("thanksTitle", "Title")}
                {word("thanks", "Message", true)}
              </div>
            </SettingRow>
            <SettingRow label="Look">
              <fieldset className="m-0 grid grid-cols-3 gap-2.5 border-0 p-0">
                <legend className="sr-only">Theme</legend>
                {[{ key: null, name: "Default", look: {} }, ...THEME_PRESETS].map((p) => (
                  <ThemeTile
                    key={p.name}
                    name={`${id}-theme`}
                    label={p.name}
                    look={p.look}
                    checked={page.theme === p.key}
                    onPick={() => change({ theme: p.key })}
                  />
                ))}
              </fieldset>
              <CollectLogo
                projectId={project.id}
                logo={logo}
                allowed={logoAllowed}
                fileUrl={(logoId) => `${new URL(url).origin}/files/logo/${logoId}`}
                onChange={setLogo}
              />
            </SettingRow>
          </div>
          <section aria-label="Preview" className="min-w-0 bg-background p-4 lg:p-6">
            <div className="sticky top-18 grid gap-4">
              <Views view={view} onChange={setView} />
              <div inert className="overflow-hidden rounded-sm border border-border">
                <Preview
                  project={project.name}
                  page={page}
                  logo={logoAllowed ? logo : null}
                  badge={badge}
                  asksEmail={purchaseAllowed && payments !== null}
                  view={view}
                />
              </div>
            </div>
          </section>
        </div>
      </div>
    </OwnerProvider>
  );
}

function Word({
  label,
  value,
  max,
  long,
  placeholder,
  onChange,
}: {
  label: string;
  value: string;
  max: number;
  long: boolean;
  placeholder: string;
  onChange: (value: string) => void;
}) {
  const id = useId();
  const props = { id, value, maxLength: max, placeholder };
  return (
    <div className="grid gap-1.5">
      <label htmlFor={id} className="text-[0.8125rem] font-medium">
        {label}
      </label>
      {long ? (
        <Textarea
          {...props}
          className="min-h-16"
          onChange={(e) => onChange(e.currentTarget.value)}
        />
      ) : (
        <Input {...props} onChange={(e) => onChange(e.currentTarget.value)} />
      )}
    </div>
  );
}

function Views({ view, onChange }: { view: View; onChange: (view: View) => void }) {
  return (
    <fieldset className="m-0 flex justify-self-center rounded-sm border border-border bg-card p-0.5">
      <legend className="sr-only">Show</legend>
      {VIEWS.map(([key, name]) => (
        <button
          key={key}
          type="button"
          aria-pressed={view === key}
          onClick={() => onChange(key)}
          className={cn(
            "h-7 rounded-[3px] px-3 text-xs text-muted-foreground outline-none hover:text-foreground focus-visible:ring-2 focus-visible:ring-ring focus-visible:ring-inset pointer-coarse:h-10",
            view === key && "bg-muted font-medium text-foreground",
          )}
        >
          {name}
        </button>
      ))}
    </fieldset>
  );
}

/** The page as visitors get it, from the same parts (packages/ui collect-page.tsx). */
function Preview({
  project,
  page,
  logo,
  badge,
  asksEmail,
  view,
}: {
  project: string;
  page: CollectPage;
  logo: string | null;
  badge: boolean;
  asksEmail: boolean;
  view: View;
}) {
  const id = useId();
  const look = collectLook(page.theme);
  // What an empty title shows is the default's, as on the page (core storedCollectPage).
  const base = collectPageOf(null, project);
  const thanks = view === "thanks";
  return (
    <CollectPaper
      look={look}
      logo={logo}
      badge={badge ? <CollectBadge /> : null}
      middle={thanks}
      className="min-h-96"
    >
      {thanks ? (
        <CollectWords title={page.thanksTitle.trim() || base.thanksTitle} text={page.thanks} />
      ) : (
        <>
          <CollectWords title={page.title.trim() || base.title} text={page.intro} />
          <div className="grid w-full gap-7">
            <CollectFields
              id={id}
              asks={page.asks}
              consent={collectConsent(project, page.asks)}
              limits={COLLECT_FIELD_LIMITS}
              email={asksEmail ? <CollectEmail id={id} project={project} /> : null}
            />
            <CollectSend look={look} type="button">
              Send testimonial
            </CollectSend>
          </div>
        </>
      )}
    </CollectPaper>
  );
}
