"use client";

import type { FormDefinition } from "@papertwig/core";
import { settingsOf } from "@papertwig/core/form-access";
import { setSettings } from "@papertwig/core/form-edit";
import { PLANS, type PlanKey } from "@papertwig/core/plans";
import type { Edit } from "./builder";
import { PlanTag, SettingsCard, SwitchField } from "./controls";

/** The cheapest plan that may hide the badge, for its tag. */
const BADGE_PLAN = (["free", "starter", "pro"] as const).find((k) => PLANS[k].badgeRemovable);

// Settings › General › Display: how a paged form moves, whether the badge shows (paid plans
// may hide it), plus what arrives later (loading screen) shown switched off. Takes effect
// when the form is published.
export function DisplaySettings({
  draft,
  edit,
  plan,
}: {
  draft: FormDefinition;
  edit: Edit;
  plan: PlanKey;
}) {
  const s = settingsOf(draft);
  const canHide = PLANS[plan].badgeRemovable;
  const paged = draft.layout !== "single";
  // Defaults are stored as nothing: progress bar and arrows on, auto-advance off.
  const set = (patch: Parameters<typeof setSettings>[1]) => edit((d) => setSettings(d, patch));
  const onlyPaged = "Only for forms shown a question or a page at a time.";
  return (
    <SettingsCard title="Display">
      <SwitchField
        label="Progress bar"
        checked={s.progressBar}
        disabled={!paged}
        onChange={(on) => set({ progressBar: on ? undefined : false })}
        hint={paged ? "A thin bar at the top shows how far through the form they are." : onlyPaged}
      />
      <SwitchField
        label="Auto-advance"
        checked={s.autoAdvance}
        disabled={draft.layout !== "steps"}
        onChange={(on) => set({ autoAdvance: on || undefined })}
        hint={
          draft.layout === "steps"
            ? "Moves on as soon as someone picks an answer on single choice, dropdown, rating, scale and NPS."
            : "Only for forms shown one question at a time."
        }
      />
      <SwitchField
        label="Navigation arrows"
        checked={s.arrows}
        disabled={!paged}
        onChange={(on) => set({ arrows: on ? undefined : false })}
        hint={
          paged ? "Up and down arrows in the corner. Off shows a Back button instead." : onlyPaged
        }
      />
      <SwitchField
        label="Loading screen"
        tag={<PlanTag />}
        checked={false}
        disabled
        onChange={() => {}}
        hint="Shows your logo while the form loads. Arrives with themes."
      />
      <SwitchField
        label="Anonymous"
        checked
        disabled
        onChange={() => {}}
        hint="Always on: Pitcher Forms keeps no IP address, device or location with responses."
      />
      <SwitchField
        label="“Made with papertwig”"
        tag={canHide || !BADGE_PLAN ? undefined : <PlanTag name={PLANS[BADGE_PLAN].name} />}
        checked={canHide ? s.badge : true}
        disabled={!canHide}
        onChange={(on) => set({ badge: on ? undefined : false })}
        hint={
          canHide
            ? "A small link in the corner of the form. Switch it off to hide it."
            : "Always shown on Free. Upgrade to hide it."
        }
      />
    </SettingsCard>
  );
}
