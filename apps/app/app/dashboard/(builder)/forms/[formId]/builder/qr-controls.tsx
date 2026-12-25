"use client";

import { FORM_LIMITS } from "@papertwig/core/form-rules";
import { PLAIN_QR, QR_CORNERS, QR_DOTS, type QrStyle, renderQrSvg } from "@papertwig/core/qr-rules";
import { Button } from "@papertwig/ui/components/button";
import { cn } from "@papertwig/ui/lib/utils";
import { DownloadIcon, LoaderIcon } from "lucide-react";
import { useId, useRef, useState } from "react";
import { NativeSelect } from "../../../../(app)/forms/native-select";
import { pictureUrl, uploadPicture, useBuilderFiles } from "./files";
import { svgDataUrl } from "./qr-files";

const FORMATS = [
  { value: "png-1024", label: "PNG, 1024 px", format: 1024 },
  { value: "png-2048", label: "PNG, 2048 px", format: 2048 },
  { value: "svg", label: "SVG", format: "svg" },
] as const;
export type QrFormat = (typeof FORMATS)[number]["format"];

const DOT_NAMES = {
  square: "Square",
  rounded: "Rounded",
  dots: "Dots",
  classy: "Classy",
  bars: "Bars",
};
const CORNER_NAMES = { square: "Square", rounded: "Rounded", circle: "Circle", leaf: "Leaf" };
const MB = 1024 * 1024;
const name = "text-[0.8125rem] font-medium";

/** One button, and the kind of file it saves. */
export function QrDownload({
  busy,
  onDownload,
}: {
  busy: boolean;
  onDownload: (format: QrFormat) => Promise<void>;
}) {
  const [kind, setKind] = useState<string>(FORMATS[0].value);
  const format = FORMATS.find((f) => f.value === kind)?.format ?? FORMATS[0].format;
  return (
    <div className="flex flex-wrap items-center justify-center gap-2">
      <Button
        type="button"
        variant="outline"
        size="sm"
        disabled={busy}
        onClick={() => void onDownload(format)}
      >
        <DownloadIcon aria-hidden /> Download
      </Button>
      <NativeSelect
        aria-label="File"
        compact
        value={kind}
        onChange={(e) => setKind(e.target.value)}
      >
        {FORMATS.map((f) => (
          <option key={f.value} value={f.value}>
            {f.label}
          </option>
        ))}
      </NativeSelect>
    </div>
  );
}

/** A choice shown as what it makes. */
export function Tile({
  name,
  svg,
  picked,
  onPick,
}: {
  name: string;
  svg: string;
  picked: boolean;
  onPick: () => void;
}) {
  return (
    <button
      type="button"
      aria-pressed={picked}
      onClick={onPick}
      className={cn(
        "grid min-w-0 justify-items-center gap-1 rounded-sm border border-border p-1.5 text-xs text-muted-foreground outline-none hover:border-input focus-visible:ring-2 focus-visible:ring-ring",
        picked &&
          "border-foreground font-semibold text-foreground shadow-[inset_0_0_0_1px_var(--foreground)]",
      )}
    >
      <img src={svgDataUrl(svg)} alt="" width={56} height={56} className="h-auto w-full max-w-14" />
      {name}
    </button>
  );
}

/** Part of a real code, enlarged: `at` modules from its top left, `size` across. */
const closeUp = (url: string, style: Partial<QrStyle>, at: number, size: number) =>
  renderQrSvg(url, { ...PLAIN_QR, ...style }, { pixels: 64 }).svg.replace(
    /viewBox="[^"]*"/,
    `viewBox="${at} ${at} ${size} ${size}"`,
  );

/** The dots' and corners' shapes. Over a logo that fills the code, dots are square or round. */
export function Shapes({
  url,
  style,
  onChange,
}: {
  url: string;
  style: QrStyle;
  onChange: (patch: Partial<QrStyle>) => void;
}) {
  const round = style.dots === "dots";
  return (
    <div className="grid gap-4">
      <fieldset className="m-0 min-w-0 border-0 p-0">
        <legend className={cn(name, "mb-2")}>Dots</legend>
        <div className="grid grid-cols-6 gap-2 @max-xl:grid-cols-3">
          {QR_DOTS.filter((d) => !style.logoFill || d === "square" || d === "dots").map((d) => (
            <Tile
              key={d}
              name={DOT_NAMES[d]}
              picked={style.logoFill ? (d === "dots") === round : style.dots === d}
              svg={closeUp(url, { dots: d }, 13, 8)}
              onPick={() => onChange({ dots: d })}
            />
          ))}
        </div>
      </fieldset>
      <fieldset className="m-0 min-w-0 border-0 p-0">
        <legend className={cn(name, "mb-2")}>Corners</legend>
        <div className="grid grid-cols-6 gap-2 @max-xl:grid-cols-3">
          {QR_CORNERS.map((c) => (
            <Tile
              key={c}
              name={CORNER_NAMES[c]}
              picked={style.corners === c}
              svg={closeUp(url, { corners: c }, 3.5, 8)}
              onPick={() => onChange({ corners: c })}
            />
          ))}
        </div>
      </fieldset>
    </div>
  );
}

export function ColourField({
  label,
  value,
  onChange,
  problem,
}: {
  label: string;
  value: string;
  onChange: (value: string) => void;
  problem?: string | null;
}) {
  const id = useId();
  return (
    <div className="flex items-center gap-2 pointer-coarse:min-h-11">
      <input
        id={id}
        type="color"
        value={value}
        aria-invalid={problem ? true : undefined}
        onChange={(e) => onChange(e.target.value)}
        className="h-8 w-10 cursor-pointer rounded-sm border border-input bg-card p-0.5 outline-none focus-visible:ring-2 focus-visible:ring-ring aria-invalid:border-destructive"
      />
      <label htmlFor={id} className="text-[0.8125rem]">
        {label}
      </label>
    </div>
  );
}

const PLACES = [
  { fill: false, label: "In the middle" },
  { fill: true, label: "Whole code" },
] as const;

export function LogoField({
  logoId,
  fill,
  busy,
  onBusy,
  onMessage,
  onLogo,
  onFill,
}: {
  logoId: string | null;
  fill: boolean;
  busy: boolean;
  onBusy: (busy: boolean) => void;
  onMessage: (message: string) => void;
  onLogo: (logoId: string | null) => void;
  onFill: (fill: boolean) => void;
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
    if (result.ok) onLogo(result.id);
    else onMessage(result.message);
  };
  return (
    <div className="flex flex-wrap items-center gap-x-3 gap-y-2.5">
      <span className={cn(name, "mr-auto")}>Logo</span>
      {logoId ? (
        <fieldset className="m-0 flex rounded-sm border border-border p-0.5">
          <legend className="sr-only">Where the logo goes</legend>
          {PLACES.map((p) => (
            <button
              key={p.label}
              type="button"
              aria-pressed={p.fill === fill}
              onClick={() => onFill(p.fill)}
              className={cn(
                "h-7 rounded-[3px] px-2.5 text-[0.8125rem] text-muted-foreground outline-none hover:text-foreground focus-visible:ring-2 focus-visible:ring-ring pointer-coarse:h-10",
                p.fill === fill && "bg-accent font-medium text-foreground",
              )}
            >
              {p.label}
            </button>
          ))}
        </fieldset>
      ) : null}
      <span className="flex items-center gap-2">
        {logoId ? (
          <img
            src={pictureUrl(files, logoId)}
            alt=""
            className="size-8 rounded-sm border border-border object-contain"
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
          <Button type="button" variant="ghost" size="sm" onClick={() => onLogo(null)}>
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
