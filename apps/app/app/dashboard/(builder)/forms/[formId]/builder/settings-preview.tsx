"use client";

import type { FormDefinition } from "@papertwig/core";
import { settingsOf } from "@papertwig/core/form-access";
import { setSettings } from "@papertwig/core/form-edit";
import { FORM_LIMITS as L } from "@papertwig/core/form-rules";
import { hasFeature, type PlanKey } from "@papertwig/core/plans";
import type { Edit } from "./builder";
import { Group, TextField } from "./controls";
import { pictureUrl, useBuilderFiles } from "./files";
import { CoverSlot } from "./picture-slot";
import { PlanBadge } from "./plan-badge";

// Settings › Link preview: what a shared link shows in chats and social posts. The share
// image and favicon need Starter. Takes effect when the form is published.
export function PreviewSettings({
  name,
  draft,
  edit,
  plan,
}: {
  name: string;
  draft: FormDefinition;
  edit: Edit;
  plan: PlanKey;
}) {
  const p = settingsOf(draft).preview;
  const files = useBuilderFiles();
  const set = (patch: Partial<typeof p>) =>
    edit((d) => setSettings(d, { preview: { ...settingsOf(d).preview, ...patch } }));
  const image = hasFeature(plan, "previewImage");
  const favicon = hasFeature(plan, "favicon");
  const title = p.title || name;

  return (
    <div className="grid gap-4">
      <Group title="Text">
        <TextField
          label="Title"
          value={p.title ?? ""}
          placeholder={name}
          maxLength={L.previewTitleChars}
          onChange={(v) => set({ title: v.trim() === "" ? undefined : v })}
          hint="Leave empty to use the form's name."
        />
        <TextField
          label="Description"
          value={p.description ?? ""}
          placeholder="Optional"
          multiline
          maxLength={L.previewDescriptionChars}
          onChange={(v) => set({ description: v.trim() === "" ? undefined : v })}
        />
      </Group>
      <Group
        title="Pictures"
        action={image && favicon ? undefined : <PlanBadge feature="previewImage" />}
      >
        <CoverSlot
          label="Share image"
          imageId={p.imageId}
          disabled={!image}
          onChange={(imageId) => set({ imageId })}
          hint="1200 × 630 pixels looks best."
        />
        <CoverSlot
          label="Favicon"
          square
          imageId={p.faviconId}
          disabled={!favicon}
          onChange={(faviconId) => set({ faviconId })}
          hint="A square picture, shown in the browser tab."
        />
      </Group>
      <section aria-label="How the link looks" className="grid gap-2">
        <p className="text-xs font-semibold text-muted-foreground">How the link looks</p>
        <div className="max-w-sm overflow-hidden rounded-xl border border-border bg-card">
          {p.imageId ? (
            <img
              src={pictureUrl(files, p.imageId)}
              alt=""
              className="aspect-[1.91/1] w-full object-cover"
            />
          ) : (
            <div aria-hidden className="aspect-[1.91/1] w-full bg-muted" />
          )}
          <div className="grid gap-0.5 p-3">
            <p className="truncate text-sm font-semibold">{title}</p>
            {p.description ? (
              <p className="line-clamp-2 text-xs text-muted-foreground">{p.description}</p>
            ) : null}
          </div>
        </div>
      </section>
    </div>
  );
}
