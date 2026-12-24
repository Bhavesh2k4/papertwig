"use client";

import type { FormDefinition } from "@papertwig/core";
import { settingsOf } from "@papertwig/core/form-access";
import { setSettings } from "@papertwig/core/form-edit";
import { FORM_LIMITS as L } from "@papertwig/core/form-rules";
import { hasFeature, type PlanKey } from "@papertwig/core/plans";
import { Input } from "@papertwig/ui/components/input";
import { Label } from "@papertwig/ui/components/label";
import { Textarea } from "@papertwig/ui/components/textarea";
import { ImageIcon } from "lucide-react";
import { useId } from "react";
import type { Edit } from "./builder";
import { HelpTip } from "./controls";
import { pictureUrl, useBuilderFiles } from "./files";
import { UploadRow } from "./picture-slot";
import { UpgradeTag } from "./upgrade-tag";

// Settings › Link preview (owner's builder mockups): what a shared link shows in chats and
// social posts, with the card it makes beside it. The share image and favicon need
// paid plans. Takes effect when the form is published.
export function PreviewSettings({
  name,
  draft,
  edit,
  plan,
  url,
}: {
  name: string;
  draft: FormDefinition;
  edit: Edit;
  plan: PlanKey;
  /** The form's public address: its host shows on the card. */
  url: string;
}) {
  const p = settingsOf(draft).preview;
  const files = useBuilderFiles();
  const set = (patch: Partial<typeof p>) =>
    edit((d) => setSettings(d, { preview: { ...settingsOf(d).preview, ...patch } }));
  const image = hasFeature(plan, "previewImage");
  const favicon = hasFeature(plan, "favicon");
  const title = p.title || name;
  const id = useId();
  const field = "border-input/50 text-[0.8125rem] md:text-[0.8125rem]";
  return (
    <section aria-labelledby={`${id}-h`} className="grid gap-2.5">
      <h3 id={`${id}-h`} className="text-[0.9375rem] font-semibold">
        Link preview
      </h3>
      <div className="grid items-start gap-6 lg:grid-cols-[minmax(0,1fr)_340px]">
        <div className="rounded-xl border border-border bg-card py-1">
          <div className="grid gap-2 px-5 pt-3.5 pb-1.5">
            <Label htmlFor={`${id}-t`} className="inline-flex items-center gap-1.5">
              Title
              <HelpTip label="Title">Leave empty to use the form's name.</HelpTip>
            </Label>
            <Input
              id={`${id}-t`}
              value={p.title ?? ""}
              placeholder={name}
              maxLength={L.previewTitleChars}
              className={`h-9 ${field}`}
              onChange={(e) =>
                set({ title: e.target.value.trim() === "" ? undefined : e.target.value })
              }
            />
          </div>
          <div className="grid gap-2 px-5 pt-1.5 pb-3.5">
            <Label htmlFor={`${id}-d`}>Description</Label>
            <Textarea
              id={`${id}-d`}
              value={p.description ?? ""}
              placeholder="Optional"
              maxLength={L.previewDescriptionChars}
              className={`min-h-[72px] ${field}`}
              onChange={(e) =>
                set({ description: e.target.value.trim() === "" ? undefined : e.target.value })
              }
            />
          </div>
          <div className="border-t border-border px-5 py-2.5">
            <UploadRow
              label="Share image"
              tag={
                <>
                  {image ? null : <UpgradeTag feature="share image" />}
                  <HelpTip label="Share image">1200 × 630 pixels looks best.</HelpTip>
                </>
              }
              imageId={p.imageId}
              disabled={!image}
              onChange={(imageId) => set({ imageId })}
            />
          </div>
          <div className="border-t border-border px-5 py-2.5">
            <UploadRow
              label="Favicon"
              tag={
                <>
                  {favicon ? null : <UpgradeTag feature="favicon" />}
                  <HelpTip label="Favicon">A square picture, shown in the browser tab.</HelpTip>
                </>
              }
              imageId={p.faviconId}
              disabled={!favicon}
              onChange={(faviconId) => set({ faviconId })}
            />
          </div>
        </div>
        <figure
          aria-label="How the link looks"
          className="m-0 overflow-hidden rounded-xl border border-border bg-card"
        >
          {p.imageId ? (
            <img
              src={pictureUrl(files, p.imageId)}
              alt=""
              className="h-[178px] w-full border-b border-border object-cover"
            />
          ) : (
            <div
              aria-hidden
              className="grid h-[178px] place-items-center border-b border-border bg-sidebar text-subtle-foreground"
            >
              <ImageIcon className="size-6" />
            </div>
          )}
          <figcaption className="grid gap-0.5 px-4 py-3.5">
            <span className="truncate text-[11px] tracking-[0.04em] text-subtle-foreground uppercase">
              {hostOf(url)}
            </span>
            <span className="mt-0.5 truncate text-base font-semibold">{title}</span>
            {p.description ? (
              <span className="line-clamp-2 text-[0.8125rem] text-muted-foreground">
                {p.description}
              </span>
            ) : null}
          </figcaption>
        </figure>
      </div>
    </section>
  );
}

function hostOf(url: string): string {
  try {
    return new URL(url).host;
  } catch {
    return url;
  }
}
