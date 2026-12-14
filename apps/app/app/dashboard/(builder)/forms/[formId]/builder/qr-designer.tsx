"use client";

import { FORM_LIMITS } from "@papertwig/core/form-rules";
import { hasFeature, type PlanKey } from "@papertwig/core/plans";
import {
  colourProblem,
  PLAIN_QR,
  QR_CAPTION_MAX,
  QR_CORNERS,
  QR_DOTS,
  QR_PRESETS,
  type QrStyle,
  renderQrSvg,
} from "@papertwig/core/qr-rules";
import { Button } from "@papertwig/ui/components/button";
import { Label } from "@papertwig/ui/components/label";
import { DownloadIcon, LoaderIcon } from "lucide-react";
import { useEffect, useId, useMemo, useRef, useState } from "react";
import { NativeSelect } from "../../../../(app)/forms/native-select";
import { saveQrStyleAction } from "../actions";
import { PlanTag, SelectField, TextField } from "./controls";
import { pictureUrl, uploadPicture, useBuilderFiles } from "./files";
import { downloadPng, downloadSvg, readLogo, svgDataUrl } from "./qr-files";

// The Share tab's QR code (Phase 5 slice 5): a preview of the code for the form's link,
// SVG and PNG downloads, and on Starter and up a designer (presets, shapes, colours, a
// caption, a logo from the form's pictures). Colours that would not scan show a message,
// and the preview and downloads keep the last design that scans. Saving applies at once.

const DOT_NAMES = { square: "Square", rounded: "Rounded", dots: "Dots", classy: "Classy" };
const CORNER_NAMES = { square: "Square", rounded: "Rounded", circle: "Circle" };
const SIZES = [1024, 2048] as const;
const MB = 1024 * 1024;

const problemsOf = (s: QrStyle) => ({
  dotColor: colourProblem(s.dotColor, s.background),
  cornerColor: colourProblem(s.cornerColor, s.background),
});

export function QrCode({
  url,
  plan,
  saved: initial,
}: {
  url: string;
  plan: PlanKey;
  /** The design to start from: the saved one, or the plain code (server checked). */
  saved: QrStyle;
}) {
  const files = useBuilderFiles();
  const canDesign = hasFeature(plan, "qrStyle");
  const [saved, setSaved] = useState(initial);
  const [draft, setDraft] = useState(initial);
  const [shown, setShown] = useState(initial);
  const [logo, setLogo] = useState<{ id: string; data: string | null } | null>(null);
  const [message, setMessage] = useState("");
  const [busy, setBusy] = useState<"" | "save" | "upload" | "png">("");
  const [size, setSize] = useState<(typeof SIZES)[number]>(1024);
  const problems = problemsOf(draft);
  const scans = !problems.dotColor && !problems.cornerColor;
  if (scans && draft !== shown) setShown(draft);

  // The logo's picture, read again only when it changes.
  useEffect(() => {
    const id = shown.logoId;
    if (!id) return;
    let live = true;
    void readLogo(pictureUrl(files, id)).then((data) => {
      if (live) setLogo({ id, data });
    });
    return () => {
      live = false;
    };
  }, [files, shown.logoId]);
  const logoData = shown.logoId && logo?.id === shown.logoId ? logo.data : null;
  const logoFailed = Boolean(shown.logoId && logo?.id === shown.logoId && logo.data === null);

  const preview = useMemo(
    () => renderQrSvg(url, shown, { logo: logoData, pixels: 480 }),
    [url, shown, logoData],
  );
  const fileName = `${url.split("/").pop() || "form"}-qr`;
  const change = (patch: Partial<QrStyle>) => {
    setDraft((d) => ({ ...d, ...patch }));
    setMessage("");
  };
  const dirty = JSON.stringify(draft) !== JSON.stringify(saved);

  const save = async (style: QrStyle | null) => {
    setBusy("save");
    const result = await saveQrStyleAction({ id: files.formId, style });
    setBusy("");
    if (!result.ok) return setMessage(result.message);
    const next = style ?? PLAIN_QR;
    setSaved(next);
    setDraft(next);
    setMessage("Design saved.");
  };

  return (
    <div className="grid gap-5 md:grid-cols-[minmax(0,17rem)_1fr]">
      <div className="grid content-start gap-3">
        <img
          src={svgDataUrl(preview.svg)}
          alt={`QR code for ${url}`}
          width={240}
          height={Math.round((240 * preview.height) / preview.width)}
          className="w-full max-w-68 rounded-lg border border-border"
        />
        {logoFailed ? (
          <p className="text-xs text-destructive">
            The logo could not be loaded, so the code shows without it.
          </p>
        ) : null}
        <div className="flex flex-wrap items-center gap-2">
          <Button
            type="button"
            variant="outline"
            size="sm"
            aria-label="Download SVG"
            onClick={() => downloadSvg(renderQrSvg(url, shown, { logo: logoData }).svg, fileName)}
          >
            <DownloadIcon aria-hidden /> SVG
          </Button>
          <Button
            type="button"
            variant="outline"
            size="sm"
            disabled={busy === "png"}
            aria-label="Download PNG"
            onClick={async () => {
              setBusy("png");
              const svg = renderQrSvg(url, shown, { logo: logoData, pixels: size });
              if (!(await downloadPng(svg, fileName))) setMessage("The PNG could not be made.");
              setBusy("");
            }}
          >
            <DownloadIcon aria-hidden /> PNG
          </Button>
          <SizeSelect value={size} onChange={setSize} />
        </div>
      </div>

      {canDesign ? (
        <div className="grid content-start gap-1">
          <Presets current={draft} onPick={(style) => change({ ...style, logoId: draft.logoId })} />
          <SelectField
            label="Dots"
            value={draft.dots}
            onChange={(v) => change({ dots: QR_DOTS.find((d) => d === v) ?? "square" })}
          >
            {QR_DOTS.map((d) => (
              <option key={d} value={d}>
                {DOT_NAMES[d]}
              </option>
            ))}
          </SelectField>
          <SelectField
            label="Corners"
            value={draft.corners}
            onChange={(v) => change({ corners: QR_CORNERS.find((c) => c === v) ?? "square" })}
          >
            {QR_CORNERS.map((c) => (
              <option key={c} value={c}>
                {CORNER_NAMES[c]}
              </option>
            ))}
          </SelectField>
          <ColourField
            label="Dot colour"
            value={draft.dotColor}
            onChange={(dotColor) => change({ dotColor })}
            problem={problems.dotColor}
          />
          <ColourField
            label="Corner colour"
            value={draft.cornerColor}
            onChange={(cornerColor) => change({ cornerColor })}
            problem={problems.cornerColor}
          />
          <ColourField
            label="Background"
            value={draft.background}
            onChange={(background) => change({ background })}
          />
          <TextField
            label="Caption"
            inline
            value={draft.caption}
            maxLength={QR_CAPTION_MAX}
            placeholder="None"
            hint="Shown in a band under the code, like “Scan me”."
            onChange={(caption) => change({ caption: caption.replace(/[\r\n]/g, " ") })}
          />
          <LogoRow
            logoId={draft.logoId}
            busy={busy === "upload"}
            onBusy={(b) => setBusy(b ? "upload" : "")}
            onMessage={setMessage}
            onChange={(logoId) => change({ logoId })}
          />
          <div className="mt-2 flex flex-wrap items-center gap-2">
            <Button
              type="button"
              size="sm"
              disabled={!dirty || !scans || busy !== ""}
              onClick={() => void save(draft)}
            >
              {busy === "save" ? <LoaderIcon aria-hidden className="animate-spin" /> : null}
              Save design
            </Button>
            <Button
              type="button"
              variant="ghost"
              size="sm"
              disabled={busy !== ""}
              onClick={() => void save(null)}
            >
              Back to plain
            </Button>
          </div>
        </div>
      ) : (
        <p className="text-sm text-muted-foreground">
          <PlanTag feature="qrStyle" /> Choose colours, shapes, a caption and your logo on the
          Starter plan or above.
        </p>
      )}
      <p role="status" className="text-xs text-muted-foreground md:col-span-2 empty:hidden">
        {message}
      </p>
    </div>
  );
}

function Presets({ current, onPick }: { current: QrStyle; onPick: (s: QrStyle) => void }) {
  const same = (s: QrStyle) =>
    JSON.stringify({ ...s, logoId: null }) === JSON.stringify({ ...current, logoId: null });
  return (
    <fieldset className="mb-2 grid gap-1.5">
      <legend className="mb-1.5 text-[0.8125rem]">Start from</legend>
      <div className="flex flex-wrap gap-1.5">
        {QR_PRESETS.map((p) => (
          <Button
            key={p.name}
            type="button"
            size="sm"
            variant={same(p.style) ? "default" : "outline"}
            aria-pressed={same(p.style)}
            onClick={() => onPick(p.style)}
          >
            {p.name}
          </Button>
        ))}
      </div>
    </fieldset>
  );
}

function ColourField({
  label,
  value,
  onChange,
  problem,
}: {
  label: string;
  value: string;
  onChange: (v: string) => void;
  problem?: string | null;
}) {
  const id = useId();
  return (
    <div className="grid gap-1">
      <div className="flex min-h-9 items-center justify-between gap-3 text-[0.8125rem] max-md:min-h-11">
        <Label htmlFor={id} className="text-[0.8125rem] font-normal">
          {label}
        </Label>
        <span className="flex items-center gap-2">
          <span aria-hidden className="font-mono text-xs text-muted-foreground">
            {value}
          </span>
          <input
            id={id}
            type="color"
            value={value}
            aria-invalid={problem ? true : undefined}
            aria-describedby={problem ? `${id}-problem` : undefined}
            onChange={(e) => onChange(e.target.value)}
            className="h-8 w-10 cursor-pointer rounded-md border border-input bg-card p-0.5 outline-none focus-visible:ring-2 focus-visible:ring-ring"
          />
        </span>
      </div>
      {problem ? (
        <p id={`${id}-problem`} className="text-xs font-medium text-destructive">
          {problem}
        </p>
      ) : null}
    </div>
  );
}

function LogoRow({
  logoId,
  busy,
  onBusy,
  onMessage,
  onChange,
}: {
  logoId: string | null;
  busy: boolean;
  onBusy: (busy: boolean) => void;
  onMessage: (m: string) => void;
  onChange: (logoId: string | null) => void;
}) {
  const files = useBuilderFiles();
  const input = useRef<HTMLInputElement>(null);
  const pick = async (file: File | undefined) => {
    if (!file) return;
    if (file.size > FORM_LIMITS.pictureBytes) {
      return onMessage(`Logos can be up to ${Math.round(FORM_LIMITS.pictureBytes / MB)} MB.`);
    }
    onBusy(true);
    const result = await uploadPicture(files, file);
    onBusy(false);
    if (result.ok) onChange(result.id);
    else onMessage(result.message);
  };
  return (
    <div className="flex min-h-9 items-center justify-between gap-3 text-[0.8125rem] max-md:min-h-11">
      <span>Logo</span>
      <span className="flex items-center gap-2">
        {logoId ? (
          <img
            src={pictureUrl(files, logoId)}
            alt=""
            className="size-8 rounded border border-border object-contain"
          />
        ) : null}
        <Button
          type="button"
          variant="outline"
          size="sm"
          disabled={busy}
          onClick={() => input.current?.click()}
        >
          {busy ? <LoaderIcon aria-hidden className="animate-spin" /> : null}
          {logoId ? "Change logo" : "Upload logo"}
        </Button>
        {logoId ? (
          <Button type="button" variant="ghost" size="sm" onClick={() => onChange(null)}>
            Remove logo
          </Button>
        ) : null}
        <input
          ref={input}
          type="file"
          accept="image/png,image/jpeg,image/webp"
          className="sr-only"
          tabIndex={-1}
          aria-hidden
          onChange={(e) => {
            void pick(e.target.files?.[0]);
            e.target.value = "";
          }}
        />
      </span>
    </div>
  );
}

function SizeSelect({ value, onChange }: { value: number; onChange: (v: 1024 | 2048) => void }) {
  const id = useId();
  return (
    <span className="flex items-center">
      <Label htmlFor={id} className="sr-only">
        PNG size
      </Label>
      <NativeSelect
        id={id}
        compact
        value={value}
        onChange={(e) => onChange(e.target.value === "2048" ? 2048 : 1024)}
      >
        {SIZES.map((s) => (
          <option key={s} value={s}>
            {s} px
          </option>
        ))}
      </NativeSelect>
    </span>
  );
}
