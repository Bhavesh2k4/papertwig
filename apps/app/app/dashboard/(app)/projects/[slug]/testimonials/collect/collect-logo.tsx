"use client";

import { AVATAR_MAX_BYTES, AVATAR_TYPES } from "@papertwig/core/testimonial";
import { COLLECT_ERRORS, type CollectLogoResponse } from "@papertwig/core/testimonial-collect";
import { Button } from "@papertwig/ui/components/button";
import { XIcon } from "lucide-react";
import { useState } from "react";
import { UpgradeTag } from "../../../../../(builder)/forms/[formId]/builder/upgrade-tag";

const FAILED = "That did not work. Check your connection and try again.";

/** The page's logo: upload one in place of the last, or take it off. */
export function CollectLogo({
  projectId,
  logo,
  allowed,
  fileUrl,
  onChange,
}: {
  projectId: string;
  logo: string | null;
  allowed: boolean;
  fileUrl: (logoId: string) => string;
  onChange: (logo: string | null) => void;
}) {
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const send = async (work: (route: string) => Promise<string | null>) => {
    setBusy(true);
    setError(null);
    setError(await work(`/api/projects/${projectId}/testimonials/logo`).catch(() => FAILED));
    setBusy(false);
  };
  const upload = (file: File) => {
    if (file.size > AVATAR_MAX_BYTES) return setError(COLLECT_ERRORS.logoSize);
    void send(async (route) => {
      const body = new FormData();
      body.set("file", file);
      const res = await fetch(route, { method: "POST", body });
      const answer = (await res.json()) as CollectLogoResponse;
      if (!answer.ok) return answer.message;
      onChange(fileUrl(answer.id));
      return null;
    });
  };
  const remove = () =>
    send(async (route) => {
      const res = await fetch(route, { method: "DELETE" });
      if (!res.ok) return FAILED;
      onChange(null);
      return null;
    });
  return (
    <div className="grid gap-1.5">
      <div className="flex min-h-9 items-center gap-2 text-sm">
        <span className="mr-auto flex items-center gap-2 font-medium">
          Logo {allowed ? null : <UpgradeTag feature="your own logo" />}
        </span>
        {logo ? (
          <>
            <img
              src={logo}
              alt="Your logo"
              crossOrigin="anonymous"
              className="h-7 max-w-24 object-contain"
            />
            <Button
              size="icon-sm"
              variant="ghost"
              aria-label="Remove the logo"
              disabled={busy}
              onClick={() => void remove()}
            >
              <XIcon aria-hidden />
            </Button>
          </>
        ) : null}
        {allowed ? (
          <label className="inline-flex h-8 cursor-pointer items-center rounded-sm border border-input bg-card px-3 text-[0.8125rem] font-medium hover:bg-accent has-focus-visible:ring-2 has-focus-visible:ring-ring has-disabled:opacity-60 pointer-coarse:h-11">
            {busy ? "Saving…" : logo ? "Replace" : "Upload"}
            <span className="sr-only"> logo</span>
            <input
              type="file"
              accept={AVATAR_TYPES.join(",")}
              disabled={busy}
              className="sr-only"
              onChange={(e) => {
                const file = e.currentTarget.files?.[0];
                e.currentTarget.value = "";
                if (file) upload(file);
              }}
            />
          </label>
        ) : null}
      </div>
      {error ? (
        <p role="alert" className="text-[0.8125rem] font-medium text-destructive">
          {error}
        </p>
      ) : null}
    </div>
  );
}
