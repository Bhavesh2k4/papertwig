"use client";

// Loaded only on forms with a signature question (ARCHITECTURE.md, performance budgets).
// The answer is an upload id: the drawing is saved as a PNG through the upload prop
// (slice 6 stores it), on its own when the visitor goes on or leaves the page (owner,
// 2026-12-26: a signature drawn and not saved was lost). Typing a name draws it on the pad, so
// the question also works by keyboard alone.
import { Button } from "@papertwig/ui/components/button";
import { Input } from "@papertwig/ui/components/input";
import { Label } from "@papertwig/ui/components/label";
import { CheckIcon } from "lucide-react";
import { useEffect, useRef, useState } from "react";
import SignaturePad from "signature_pad";
import { linePart } from "./stage";
import type { QuestionProps } from "./types";

type State = { kind: "empty" | "drawn" | "saving" | "saved" } | { kind: "error"; message: string };

function canvasBlob(canvas: HTMLCanvasElement): Promise<Blob | null> {
  return new Promise((resolve) => canvas.toBlob(resolve, "image/png"));
}

export default function SignatureQuestion({
  question: q,
  value,
  onChange,
  inputId,
  labelId,
  describedBy,
  upload,
  onUnsaved,
}: QuestionProps<"signature">) {
  const canvas = useRef<HTMLCanvasElement>(null);
  const pad = useRef<SignaturePad | null>(null);
  const [state, setState] = useState<State>({
    kind: typeof value === "string" ? "saved" : "empty",
  });
  const [typed, setTyped] = useState("");

  /** Uploads what the canvas shows: strokes, or a typed name. */
  const save = async (el: HTMLCanvasElement): Promise<boolean> => {
    if (!upload) {
      setState({ kind: "error", message: "Signatures cannot be saved here yet." });
      return false;
    }
    setState({ kind: "saving" });
    const blob = await canvasBlob(el);
    const result = blob
      ? await upload(q.id, new File([blob], "signature.png", { type: "image/png" }))
      : { ok: false as const, message: "Could not read the signature. Try again." };
    if (!result.ok) {
      setState({ kind: "error", message: result.message });
      return false;
    }
    unsaved.current = false;
    now.current.onUnsaved?.(null);
    now.current.onChange(result.id);
    setState({ kind: "saved" });
    return true;
  };

  // The pad lives as long as the question; new props from the parent must not reset it.
  const now = useRef({ onChange, onUnsaved, save });
  useEffect(() => {
    now.current = { onChange, onUnsaved, save };
  });
  const unsaved = useRef(false);
  const signed = (el: HTMLCanvasElement) => {
    unsaved.current = true;
    setState({ kind: "drawn" });
    now.current.onChange(undefined);
    now.current.onUnsaved?.(() => now.current.save(el));
  };
  const signedNow = useRef(signed);

  useEffect(() => {
    const el = canvas.current;
    if (!el) return;
    // Draw at the screen's pixel density so the line is sharp.
    const ratio = Math.max(window.devicePixelRatio || 1, 1);
    el.width = el.offsetWidth * ratio;
    el.height = el.offsetHeight * ratio;
    el.getContext("2d")?.scale(ratio, ratio);
    const p = new SignaturePad(el, { penColor: getComputedStyle(el).color });
    const drawn = () => signedNow.current(el);
    p.addEventListener("endStroke", drawn);
    pad.current = p;
    return () => {
      p.removeEventListener("endStroke", drawn);
      p.off();
      // Going back to an earlier question keeps it too.
      if (unsaved.current) void now.current.save(el);
    };
  }, []);

  const clear = () => {
    pad.current?.clear();
    unsaved.current = false;
    onUnsaved?.(null);
    setState({ kind: "empty" });
    onChange(undefined);
  };

  const signTyped = () => {
    const el = canvas.current;
    const ctx = el?.getContext("2d");
    const name = typed.trim();
    if (!el || !ctx || !pad.current || name === "") return;
    pad.current.clear();
    ctx.save();
    ctx.font = `italic 2rem ${getComputedStyle(el).fontFamily}`;
    ctx.fillStyle = getComputedStyle(el).color;
    ctx.textBaseline = "middle";
    ctx.fillText(name, 16, el.offsetHeight / 2, el.offsetWidth - 32);
    ctx.restore();
    signed(el);
  };

  return (
    <div className="grid max-w-md gap-5">
      <div className="grid gap-2">
        <canvas
          ref={canvas}
          role="img"
          aria-labelledby={labelId}
          aria-describedby={describedBy}
          className="h-40 w-full touch-none rounded-xl border-2 border-input bg-card font-serif text-foreground"
        />
        <div className="flex min-h-11 items-center justify-between gap-3 text-sm">
          <span role="status" className="flex items-center gap-1 text-muted-foreground">
            {state.kind === "saving" ? (
              "Saving…"
            ) : state.kind === "saved" || state.kind === "drawn" ? (
              <>
                <CheckIcon aria-hidden className="size-4" /> Signed
              </>
            ) : (
              "Draw your signature above."
            )}
          </span>
          {state.kind === "empty" ? null : (
            <Button type="button" variant="link" className="h-11 px-0" onClick={clear}>
              Clear
            </Button>
          )}
        </div>
      </div>
      <div className="grid gap-1.5">
        <Label htmlFor={`${inputId}-typed`}>Or type your name to sign</Label>
        <div className="flex items-end gap-3">
          <Input
            id={`${inputId}-typed`}
            autoComplete="name"
            className={linePart}
            value={typed}
            onChange={(e) => setTyped(e.target.value)}
          />
          <Button
            type="button"
            variant="outline"
            className="h-11"
            disabled={typed.trim() === ""}
            onClick={signTyped}
          >
            Sign
          </Button>
        </div>
      </div>
      <p aria-live="polite" className="text-sm text-destructive empty:hidden">
        {state.kind === "error" ? state.message : ""}
      </p>
    </div>
  );
}
