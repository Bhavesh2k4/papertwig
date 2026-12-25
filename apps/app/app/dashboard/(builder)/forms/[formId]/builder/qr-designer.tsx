"use client";

import {
  colourOfLogo,
  colourProblem,
  PLAIN_QR,
  QR_CAPTION_MAX,
  QR_PRESETS,
  type QrStyle,
  renderQrSvg,
} from "@papertwig/core/qr-rules";
import { Button } from "@papertwig/ui/components/button";
import { cn } from "@papertwig/ui/lib/utils";
import { LoaderIcon } from "lucide-react";
import { type ReactNode, useEffect, useId, useMemo, useState } from "react";
import { saveQrStyleAction } from "../actions";
import { pictureUrl, useBuilderFiles } from "./files";
import { ColourField, LogoField, QrDownload, type QrFormat, Shapes, Tile } from "./qr-controls";
import { downloadPng, downloadSvg, type Logo, readLogo, svgDataUrl } from "./qr-files";
import { fieldLook } from "./setting-row";

// The Share tab's QR code (Phase 5 slice 5; owner's pick, 2026-12-25): the code for the form's
// link and its download on one side, its design on the other. Colours that would not scan show a
// message, and the code keeps the last design that scans. Saving applies at once.

const problemsOf = (s: QrStyle) => ({
  dotColor: colourProblem(s.dotColor, s.background),
  cornerColor: colourProblem(s.cornerColor, s.background),
});

const same = (a: QrStyle, b: QrStyle) =>
  JSON.stringify({ ...PLAIN_QR, ...a }) === JSON.stringify({ ...PLAIN_QR, ...b });

type Qr = ReturnType<typeof useQr>;

/** The code for `url`, starting from the saved design or the plain one (server checked). */
export function useQr(url: string, initial: QrStyle) {
  const files = useBuilderFiles();
  const [saved, setSaved] = useState(initial);
  const [draft, setDraft] = useState(initial);
  const [shown, setShown] = useState(initial);
  const [logo, setLogo] = useState<{ id: string; read: Logo | null } | null>(null);
  const [message, setMessage] = useState("");
  const [busy, setBusy] = useState<"" | "save" | "upload" | "png">("");
  const problems = problemsOf(draft);
  const scans = !problems.dotColor && !problems.cornerColor;
  if (scans && draft !== shown) setShown(draft);

  // The logo's picture, read again only when it changes.
  useEffect(() => {
    const id = shown.logoId;
    if (!id) return;
    let live = true;
    void readLogo(pictureUrl(files, id)).then((read) => {
      if (live) setLogo({ id, read });
    });
    return () => {
      live = false;
    };
  }, [files, shown.logoId]);
  const ready = shown.logoId !== null && logo?.id === shown.logoId;
  const picture = ready ? (logo?.read ?? null) : null;

  const draw = (pixels?: number) =>
    renderQrSvg(url, shown, { logo: picture?.data, cells: picture?.cells, pixels });
  const preview = useMemo(
    () => renderQrSvg(url, shown, { logo: picture?.data, cells: picture?.cells, pixels: 480 }),
    [url, shown, picture],
  );
  const change = (patch: Partial<QrStyle>) => {
    setDraft((d) => ({ ...d, ...patch }));
    setMessage("");
  };

  return {
    url,
    draft,
    change,
    preview,
    problems,
    scans,
    busy,
    setBusy,
    message,
    setMessage,
    dirty: !same(draft, saved),
    logoFailed: ready && !picture,
    /** The logo as the whole code, in its own main colour, or back in the middle. */
    fill: (logoFill: boolean) => {
      const colour = logoFill && picture ? colourOfLogo(picture.cells, draft.background) : null;
      change({ logoFill, ...(colour ? { dotColor: colour, cornerColor: colour } : {}) });
    },
    save: async (style: QrStyle | null) => {
      setBusy("save");
      const result = await saveQrStyleAction({ id: files.formId, style }).catch(() => null);
      setBusy("");
      if (!result) return setMessage("The design could not be saved. Try again.");
      if (!result.ok) return setMessage(result.message);
      setSaved(style ?? PLAIN_QR);
      setDraft(style ?? PLAIN_QR);
      setMessage("Design saved.");
    },
    download: async (format: QrFormat) => {
      const fileName = `${url.split("/").pop() || "form"}-qr`;
      if (format === "svg") return downloadSvg(draw().svg, fileName);
      setBusy("png");
      if (!(await downloadPng(draw(format), fileName))) setMessage("The PNG could not be made.");
      setBusy("");
    },
  };
}

export function QrPanel({ qr }: { qr: Qr }) {
  const { draft, change, preview, problems } = qr;
  const id = useId();
  return (
    <div className="grid overflow-hidden rounded-sm border border-border bg-card @3xl:grid-cols-[minmax(0,5fr)_minmax(0,6fr)]">
      <section aria-labelledby={`${id}-code`} className="min-w-0">
        <Head id={`${id}-code`} title="QR code" />
        <div className="grid justify-items-center gap-4 p-6">
          <img
            src={svgDataUrl(preview.svg)}
            alt={`QR code for ${qr.url}`}
            width={280}
            height={Math.round((280 * preview.height) / preview.width)}
            className="h-auto w-full max-w-[280px] rounded-sm border border-border"
          />
          {qr.logoFailed ? (
            <p className="text-xs text-destructive">
              The logo could not be loaded, so the code shows without it.
            </p>
          ) : null}
          <QrDownload busy={qr.busy === "png"} onDownload={qr.download} />
          <p role="status" className="text-xs text-muted-foreground empty:hidden">
            {qr.message}
          </p>
        </div>
      </section>
      <section
        aria-labelledby={`${id}-design`}
        className="min-w-0 border-border @max-3xl:border-t @3xl:border-l"
      >
        <Head id={`${id}-design`} title="Design">
          <SaveButtons qr={qr} />
        </Head>
        <div className="*:border-border *:px-5 *:py-4 *:not-last:border-b">
          <fieldset className="m-0 min-w-0 border-0">
            <legend className="sr-only">Style</legend>
            <div className="grid grid-cols-6 gap-2 @max-xl:grid-cols-3">
              {QR_PRESETS.map((p) => (
                <Tile
                  key={p.name}
                  name={p.name}
                  picked={same(
                    { ...p.style, logoId: draft.logoId, logoFill: draft.logoFill },
                    draft,
                  )}
                  svg={renderQrSvg(qr.url, { ...p.style, caption: "" }, { pixels: 128 }).svg}
                  onPick={() =>
                    change({ ...p.style, logoId: draft.logoId, logoFill: draft.logoFill })
                  }
                />
              ))}
            </div>
          </fieldset>
          <LogoField
            logoId={draft.logoId}
            fill={draft.logoFill}
            busy={qr.busy === "upload"}
            onBusy={(b) => qr.setBusy(b ? "upload" : "")}
            onMessage={qr.setMessage}
            onLogo={(logoId) => change(logoId ? { logoId } : { logoId, logoFill: false })}
            onFill={qr.fill}
          />
          <Shapes url={qr.url} style={draft} onChange={change} />
          <div className="grid gap-1.5">
            <div className="flex flex-wrap gap-x-6 gap-y-2">
              <ColourField
                label="Dot colour"
                value={draft.dotColor}
                problem={problems.dotColor}
                onChange={(dotColor) => change({ dotColor })}
              />
              <ColourField
                label="Corner colour"
                value={draft.cornerColor}
                problem={problems.cornerColor}
                onChange={(cornerColor) => change({ cornerColor })}
              />
              <ColourField
                label="Background"
                value={draft.background}
                onChange={(background) => change({ background })}
              />
            </div>
            {[...new Set([problems.dotColor, problems.cornerColor])].map((problem) =>
              problem ? (
                <p key={problem} role="alert" className="text-xs font-medium text-destructive">
                  {problem}
                </p>
              ) : null,
            )}
          </div>
          <div className="flex flex-wrap items-center gap-x-4 gap-y-2">
            <label htmlFor={`${id}-caption`} className="text-[0.8125rem] font-medium">
              Caption
            </label>
            <input
              id={`${id}-caption`}
              value={draft.caption}
              maxLength={QR_CAPTION_MAX}
              placeholder="Optional"
              onChange={(e) => change({ caption: e.target.value })}
              className={cn(fieldLook, "min-w-0 flex-1")}
            />
          </div>
        </div>
      </section>
    </div>
  );
}

function Head({ id, title, children }: { id: string; title: string; children?: ReactNode }) {
  return (
    <div className="flex min-h-12 items-center gap-2 border-b border-border bg-background py-1.5 pr-3 pl-5">
      <h3 id={id} className="mr-auto text-sm font-semibold">
        {title}
      </h3>
      {children}
    </div>
  );
}

function SaveButtons({ qr }: { qr: Qr }) {
  return (
    <>
      {same(qr.draft, PLAIN_QR) ? null : (
        <Button
          type="button"
          variant="ghost"
          size="sm"
          disabled={qr.busy !== ""}
          onClick={() => void qr.save(null)}
        >
          Back to plain
        </Button>
      )}
      <Button
        type="button"
        size="sm"
        disabled={!qr.dirty || !qr.scans || qr.busy !== ""}
        onClick={() => void qr.save(qr.draft)}
      >
        {qr.busy === "save" ? <LoaderIcon aria-hidden className="animate-spin" /> : null}
        Save design
      </Button>
    </>
  );
}
