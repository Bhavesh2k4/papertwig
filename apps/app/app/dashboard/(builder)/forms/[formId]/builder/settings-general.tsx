"use client";

import { type FormDefinition, type Layout, PrivacyAddress } from "@papertwig/core";
import { setLayout, setSettings } from "@papertwig/core/form-edit";
import { FORM_LIMITS as L } from "@papertwig/core/form-rules";
import { hasFeature, type PlanKey } from "@papertwig/core/plans";
import { NAME_MAX } from "@papertwig/core/project-rules";
import { Input } from "@papertwig/ui/components/input";
import { Switch } from "@papertwig/ui/components/switch";
import { cn } from "@papertwig/ui/lib/utils";
import { type CSSProperties, type ReactNode, useId, useState } from "react";
import type { Edit } from "./builder";
import { FormSketch, LayoutPicture } from "./form-sketch";
import { UploadRow } from "./picture-slot";
import { type Items, type Part, settingItems } from "./settings-items";
import { PagesSettings } from "./settings-pages";
import { UpgradeTag } from "./upgrade-tag";

const LAYOUTS: [Layout, string][] = [
  ["steps", "One question at a time"],
  ["single", "All on one page"],
  ["sections", "Pages"],
];
const heading = "text-sm leading-[18px] font-semibold";
const noteText = "text-[0.8125rem] text-muted-foreground";

// Settings › General (Phase 10; owner's pick, 2026-12-25): a sketch of the form in the
// middle and each setting beside it, joined by a line to the part it changes. Under 1024px
// of room the sketch comes first and the settings follow as a list, without the lines.
export function GeneralSettings({
  name,
  onRename,
  draft,
  edit,
  plan,
}: {
  name: string;
  onRename: (name: string) => void;
  draft: FormDefinition;
  edit: Edit;
  plan: PlanKey;
}) {
  const nameId = useId();
  const [lit, setLit] = useState<Part | null>(null);
  const items = settingItems(draft, edit, plan);
  const ownLoader = hasFeature(plan, "ownLoader");
  const spot = { lit, onLit: setLit };
  const one =
    draft.layout === "steps"
      ? draft.questions.length < 2 && "question"
      : draft.layout === "sections" && (draft.sections ?? []).length < 2 && "page";
  return (
    <>
      <div className="mx-auto grid w-full gap-1 @max-5xl:max-w-[520px] @5xl:max-w-[380px]">
        <label htmlFor={nameId} className={noteText}>
          Form name
        </label>
        <input
          id={nameId}
          value={name}
          maxLength={NAME_MAX}
          aria-describedby={`${nameId}-note`}
          aria-invalid={name.trim() === "" || undefined}
          onChange={(e) => onRename(e.target.value)}
          className="w-full border-b border-input bg-transparent pb-1.5 text-xl font-semibold tracking-[-0.01em] outline-none focus:border-foreground focus:shadow-[0_1px_0_var(--foreground)] aria-invalid:border-destructive"
        />
        <p id={`${nameId}-note`} className="text-xs text-subtle-foreground">
          Only you see this.
        </p>
      </div>
      <div className="mx-auto grid w-full grid-cols-[minmax(0,1fr)] gap-x-10 @max-5xl:max-w-[520px] @5xl:h-[560px] @5xl:grid-cols-[minmax(0,1fr)_380px_minmax(0,1fr)]">
        <div className="relative @max-5xl:order-2">
          <SwitchSpot part="bar" items={items} side="left" top={-7} reach={0} {...spot} />
          <SwitchSpot part="advance" items={items} side="left" top={174} reach={33} {...spot} />
          <SwitchSpot part="anonymous" items={items} side="left" top={272} reach={0} {...spot} />
          <SwitchSpot part="badge" items={items} side="left" top={387} reach={10} {...spot} />
        </div>
        <div className="@max-5xl:order-1 @max-5xl:mb-6">
          <FormSketch draft={draft} items={items} lit={lit} />
        </div>
        <div className="relative @max-5xl:order-3">
          <SwitchSpot part="loading" items={items} side="right" top={24} reach={24} {...spot}>
            {items.loading.on ? (
              <UploadRow
                label="Your logo"
                // The sketch shows it.
                thumbnail={false}
                imageId={draft.settings?.loadingImageId}
                onChange={(loadingImageId) => edit((d) => setSettings(d, { loadingImageId }))}
                disabled={!ownLoader}
                tag={ownLoader ? undefined : <UpgradeTag feature="your own loading logo" />}
              />
            ) : null}
          </SwitchSpot>
          <Spot part="layout" side="right" top={134} reach={30} {...spot}>
            <LayoutPicker layout={draft.layout} onPick={(l) => edit((d) => setLayout(d, l))} />
          </Spot>
          <SwitchSpot part="arrows" items={items} side="right" top={387} reach={14} {...spot} />
          <Spot part="privacy" side="right" top={468} reach={194} rise={70} {...spot}>
            <PrivacyField draft={draft} edit={edit} />
          </Spot>
        </div>
      </div>
      <PagesSettings draft={draft} edit={edit} />
      {one ? (
        <p className={cn(noteText, "@5xl:text-center")}>
          Your form has one {one}, so the progress bar and arrows show once you add another.
        </p>
      ) : null}
    </>
  );
}

/**
 * One setting and its line. On a wide screen it sits `top` px down its column, level with its
 * part; the line crosses the 40px gap and runs `reach` px into the sketch. With `rise` it
 * then goes that far up, to a part another one is in the way of.
 */
function Spot({
  part,
  side,
  top,
  reach,
  rise = 0,
  lit,
  onLit,
  children,
}: {
  part: Part;
  side: "left" | "right";
  top: number;
  reach: number;
  rise?: number;
  lit: Part | null;
  onLit: (part: Part | null) => void;
  children: ReactNode;
}) {
  const here = lit === part;
  return (
    // biome-ignore lint/a11y/noStaticElementInteractions: pointing or focusing only lights the sketch, which screen readers skip
    <div
      onPointerEnter={() => onLit(part)}
      onPointerLeave={() => onLit(null)}
      onFocus={() => onLit(part)}
      onBlur={() => onLit(null)}
      style={{ "--top": `${top}px` } as CSSProperties}
      className={cn(
        "relative border-border @max-5xl:border-t @max-5xl:py-3.5 @5xl:absolute @5xl:top-(--top) @5xl:w-full",
        side === "left" ? "@5xl:pr-3" : "@5xl:pl-3",
      )}
    >
      {children}
      <span
        aria-hidden
        style={{
          [side === "left" ? "left" : "right"]: "calc(100% - 4px)",
          width: 44 + reach,
          top: 9 - rise,
          height: rise,
        }}
        className={cn(
          "pointer-events-none absolute z-10 @max-5xl:hidden",
          rise > 0 ? "border-b border-l" : "border-t",
          here ? "border-tool" : "border-input",
        )}
      >
        <span
          className={cn(
            "absolute -top-1 size-[7px] rounded-full",
            side === "left" ? "-right-[3px]" : "-left-1",
            here ? "bg-tool" : "bg-input",
          )}
        />
      </span>
    </div>
  );
}

function SwitchSpot({
  part,
  items,
  children,
  ...spot
}: Omit<Parameters<typeof Spot>[0], "children" | "part" | "rise"> & {
  part: keyof Items;
  items: Items;
  /** What goes with it once it is on. */
  children?: ReactNode;
}) {
  const id = useId();
  const item = items[part];
  return (
    <Spot part={part} {...spot}>
      <div className="flex items-start justify-between gap-2">
        <span className="flex flex-wrap items-center gap-x-2 gap-y-1">
          <label htmlFor={id} className={heading}>
            {item.label}
          </label>
          {item.upgrade ? <UpgradeTag feature={item.upgrade} /> : null}
        </span>
        <Switch
          id={id}
          size="xs"
          checked={item.on}
          disabled={item.disabled}
          onCheckedChange={(on) => item.set(on)}
          aria-describedby={item.note ? `${id}-note` : undefined}
          className="rounded-sm [&_span]:rounded-[3px]"
        />
      </div>
      {item.note ? (
        <p id={`${id}-note`} className={cn(noteText, "mt-1")}>
          {item.note}
        </p>
      ) : null}
      {children}
    </Spot>
  );
}

function LayoutPicker({ layout, onPick }: { layout: Layout; onPick: (layout: Layout) => void }) {
  const id = useId();
  return (
    <>
      <span id={id} className={cn(heading, "block")}>
        Layout
      </span>
      <fieldset
        aria-labelledby={id}
        className="m-0 mt-2 grid min-w-0 overflow-hidden rounded-sm border border-border p-0"
      >
        {LAYOUTS.map(([l, text]) => (
          <button
            key={l}
            type="button"
            aria-pressed={layout === l}
            onClick={() => onPick(l)}
            className={cn(
              "flex min-h-11 items-center gap-3 border-t border-border px-2.5 text-left text-[0.8125rem] text-muted-foreground outline-none first:border-t-0 hover:bg-card focus-visible:ring-2 focus-visible:ring-ring focus-visible:ring-inset",
              layout === l && "bg-card font-semibold text-foreground",
            )}
          >
            <LayoutPicture layout={l} picked={layout === l} />
            {text}
          </button>
        ))}
      </fieldset>
    </>
  );
}

function PrivacyField({ draft, edit }: { draft: FormDefinition; edit: Edit }) {
  const id = useId();
  const value = draft.settings?.privacyUrl ?? "";
  const error =
    value === "" ? undefined : PrivacyAddress.safeParse(value).error?.issues[0]?.message;
  return (
    <div className="grid gap-2">
      <label htmlFor={id} className={heading}>
        Privacy notice link
      </label>
      <Input
        id={id}
        value={value}
        placeholder="https://"
        maxLength={L.urlChars}
        aria-describedby={`${id}-note`}
        aria-invalid={error ? true : undefined}
        className="h-9 bg-card text-sm md:text-sm"
        onChange={(e) => {
          const url = e.target.value.trim();
          edit((d) => setSettings(d, { privacyUrl: url === "" ? undefined : url }));
        }}
      />
      <p id={`${id}-note`} className={cn(noteText, error && "text-destructive")}>
        {error ?? "Links to your own notice. Empty shows no link."}
      </p>
    </div>
  );
}
