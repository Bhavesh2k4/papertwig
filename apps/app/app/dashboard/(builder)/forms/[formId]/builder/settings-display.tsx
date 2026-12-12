"use client";

import type { FormDefinition } from "@papertwig/core";
import { settingsOf } from "@papertwig/core/form-access";
import { setSettings } from "@papertwig/core/form-edit";
import type { Edit } from "./builder";
import { Group, SwitchField } from "./controls";
import { SoonBadge } from "./plan-badge";

// Settings › Display: how a paged form moves. Takes effect when the form is published.
export function DisplaySettings({ draft, edit }: { draft: FormDefinition; edit: Edit }) {
  const s = settingsOf(draft);
  const paged = draft.layout !== "single";
  // Defaults are stored as nothing: progress bar and arrows on, auto-advance off.
  const set = (patch: Parameters<typeof setSettings>[1]) => edit((d) => setSettings(d, patch));
  const hint = paged ? undefined : "Only for forms shown a question or a page at a time.";
  return (
    <div className="grid gap-4">
      <Group title="Moving through the form">
        <SwitchField
          label="Progress bar"
          checked={s.progressBar}
          disabled={!paged}
          onChange={(on) => set({ progressBar: on ? undefined : false })}
          hint={hint ?? "Shows how far through the form a visitor is."}
        />
        <SwitchField
          label="Auto-advance"
          checked={s.autoAdvance}
          disabled={draft.layout !== "steps"}
          onChange={(on) => set({ autoAdvance: on || undefined })}
          hint={
            draft.layout === "steps"
              ? "Moves on after a single choice, rating, scale or dropdown answer."
              : "Only for forms shown one question at a time."
          }
        />
        <SwitchField
          label="Arrows"
          checked={s.arrows}
          disabled={!paged}
          onChange={(on) => set({ arrows: on ? undefined : false })}
          hint={hint ?? "Previous and next buttons in the corner."}
        />
      </Group>
      <Group title="Privacy">
        <p className="text-sm text-muted-foreground">
          Responses are already anonymous unless you ask for a name or email: Magpie Forms keeps no
          IP address, device or location with them.
        </p>
      </Group>
      <Group title="Branding" action={<SoonBadge />}>
        <p className="text-sm text-muted-foreground">
          A loading screen with your logo and the option to hide the “Made with Papertwig” badge
          arrive with themes.
        </p>
      </Group>
    </div>
  );
}
