"use client";

import type { FormDefinition } from "@papertwig/core";
import { settingsOf } from "@papertwig/core/form-access";
import { setSettings } from "@papertwig/core/form-edit";
import { FORM_LIMITS as L } from "@papertwig/core/form-rules";
import { hasFeature, type PlanKey } from "@papertwig/core/plans";
import { cn } from "@papertwig/ui/lib/utils";
import { GlobeIcon } from "lucide-react";
import { type ReactNode, useId, useState } from "react";
import type { Edit } from "./builder";
import { HelpTip } from "./controls";
import { pictureUrl, useBuilderFiles } from "./files";
import { UploadRow } from "./picture-slot";
import { fieldLook } from "./setting-row";
import { UpgradeTag } from "./upgrade-tag";

// Share › Link (owner, 2026-12-25; it was a section of Settings): what the link shows, set on one
// side, with the card and the browser tab it makes on the other. The share image and favicon need a
// paid plan, so without one the preview leaves them out, as the live page does.
export function LinkPreview({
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
  const host = hostOf(url);
  const id = useId();
  return (
    <div className="grid overflow-hidden rounded-sm border border-border bg-card @3xl:grid-cols-2">
      <section aria-labelledby={`${id}-details`}>
        <Head id={`${id}-details`}>Link preview</Head>
        <div className={row}>
          <label htmlFor={`${id}-t`} className="text-sm font-medium">
            Title
          </label>
          <TitleInput
            id={`${id}-t`}
            title={title}
            onChange={(t) => set({ title: t.trim() === "" || t === name ? undefined : t })}
          />
        </div>
        <div className={row}>
          <label htmlFor={`${id}-d`} className="text-sm font-medium">
            Description
          </label>
          <textarea
            id={`${id}-d`}
            value={p.description ?? ""}
            maxLength={L.previewDescriptionChars}
            placeholder="Optional"
            onChange={(e) =>
              set({ description: e.target.value.trim() === "" ? undefined : e.target.value })
            }
            className={cn(fieldLook, "field-sizing-content h-auto min-h-[62px] resize-none py-2")}
          />
        </div>
        <div className={row}>
          <UploadRow
            label={<span className="font-medium">Share image</span>}
            tag={
              <>
                <HelpTip label="Share image">1200 × 630 pixels looks best.</HelpTip>
                {image ? null : <UpgradeTag feature="share image" />}
              </>
            }
            imageId={p.imageId}
            thumbnail={false}
            disabled={!image}
            onChange={(imageId) => set({ imageId })}
          />
        </div>
        <div className={row}>
          <UploadRow
            label={<span className="font-medium">Favicon</span>}
            tag={
              <>
                <HelpTip label="Favicon">The small square picture in the browser tab.</HelpTip>
                {favicon ? null : <UpgradeTag feature="favicon" />}
              </>
            }
            imageId={p.faviconId}
            thumbnail={false}
            disabled={!favicon}
            onChange={(faviconId) => set({ faviconId })}
          />
        </div>
      </section>
      <section
        aria-labelledby={`${id}-preview`}
        className="flex flex-col border-border @max-3xl:border-t @3xl:border-l"
      >
        <Head id={`${id}-preview`}>Preview</Head>
        <div className="grid flex-1 content-center justify-items-center gap-5 bg-background p-6 *:w-full *:max-w-[380px]">
          <LinkCard
            host={host}
            title={title}
            description={p.description}
            image={image && p.imageId ? pictureUrl(files, p.imageId) : undefined}
          />
          <BrowserTab
            host={host}
            title={title}
            favicon={favicon && p.faviconId ? pictureUrl(files, p.faviconId) : undefined}
          />
        </div>
      </section>
    </div>
  );
}

const row = "grid gap-2 border-border px-5 py-4 not-last:border-b";

function Head({ id, children }: { id: string; children: ReactNode }) {
  return (
    <h3
      id={id}
      className="flex min-h-12 items-center border-b border-border bg-background px-5 text-sm font-semibold"
    >
      {children}
    </h3>
  );
}

/** Starts as the form's name, and goes back to it when left empty. */
function TitleInput({
  id,
  title,
  onChange,
}: {
  id: string;
  title: string;
  onChange: (title: string) => void;
}) {
  const [typing, setTyping] = useState<string | null>(null);
  return (
    <input
      id={id}
      value={typing ?? title}
      maxLength={L.previewTitleChars}
      onChange={(e) => {
        setTyping(e.target.value);
        onChange(e.target.value);
      }}
      onBlur={() => setTyping(null)}
      className={cn(fieldLook, "w-full")}
    />
  );
}

/** The card a chat or a post makes of the link; the picture on top, if there is one. */
function LinkCard({
  host,
  title,
  description,
  image,
}: {
  host: string;
  title: string;
  description: string | undefined;
  image: string | undefined;
}) {
  return (
    <div className="overflow-hidden rounded-sm border border-border bg-card">
      {image ? (
        <img
          crossOrigin="anonymous"
          src={image}
          alt="Shown with the link"
          className="aspect-[1200/630] w-full border-b border-border object-cover"
        />
      ) : null}
      <div className="grid gap-0.5 px-3.5 py-3">
        <span className="truncate text-xs text-subtle-foreground">{host}</span>
        <span className="line-clamp-2 text-sm font-semibold break-words">{title}</span>
        {description ? (
          <span className="line-clamp-2 text-[0.8125rem] break-words text-muted-foreground">
            {description}
          </span>
        ) : null}
      </div>
    </div>
  );
}

/** The top of a browser window with the form open. */
function BrowserTab({
  host,
  title,
  favicon,
}: {
  host: string;
  title: string;
  favicon: string | undefined;
}) {
  return (
    <div aria-hidden className="overflow-hidden rounded-sm border border-border bg-muted">
      <div className="px-2 pt-2">
        <div className="flex h-8 w-fit max-w-[210px] items-center gap-2 rounded-t-sm border border-b-0 border-border bg-card px-3 text-xs">
          {favicon ? (
            <img
              crossOrigin="anonymous"
              src={favicon}
              alt=""
              className="size-4 shrink-0 rounded-[3px] object-cover"
            />
          ) : (
            <GlobeIcon className="size-4 shrink-0 text-subtle-foreground" />
          )}
          <span className="truncate">{title}</span>
        </div>
      </div>
      <div className="border-t border-border bg-card px-3 py-2">
        <div className="truncate rounded-sm bg-muted px-2.5 py-1 text-xs text-muted-foreground">
          {host}
        </div>
      </div>
    </div>
  );
}

function hostOf(url: string): string {
  try {
    return new URL(url).host;
  } catch {
    return url;
  }
}
