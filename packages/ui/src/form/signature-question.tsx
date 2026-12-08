"use client";

// Loaded only on forms with a signature question (ARCHITECTURE.md, performance budgets).
// The answer is an upload id: the drawing is saved as a PNG through the upload prop
// (slice 6 stores it). Typing a name draws it on the pad, so the question also works by
// keyboard alone.
import { Button } from "@papertwig/ui/components/button";
import { Input } from "@papertwig/ui/components/input";
import { Label } from "@papertwig/ui/components/label";
import { CheckIcon } from "lucide-react";
import { useEffect, useRef, useState } from "react";
import SignaturePad from "signature_pad";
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
}: QuestionProps<"signature">) {
  const canvas = useRef<HTMLCanvasElement>(null);
  const pad = useRef<SignaturePad | null>(null);
  const [state, setState] = useState<State>({
    kind: typeof value === "string" ? "saved" : "empty",
  });
  const [typed, setTyped] = useState("");
  // The pad lives as long as the question; a new onChange from the parent must not reset it.
  const change = useRef(onChange);
  useEffect(() => {
    change.current = onChange;
  }, [onChange]);

  useEffect(() => {
    const el = canvas.current;
    if (!el) return;
    // Draw at the screen's pixel density so the line is sharp.
    const ratio = Math.max(window.devicePixelRatio || 1, 1);
    el.width = el.offsetWidth * ratio;
    el.height = el.offsetHeight * ratio;
    el.getContext("2d")?.scale(ratio, ratio);
    const p = new SignaturePad(el, { penColor: getComputedStyle(el).color });
    const drawn = () => {
      setState({ kind: "drawn" });
      change.current(undefined);
    };
    p.addEventListener("endStroke", drawn);
    pad.current = p;
    return () => {
      p.removeEventListener("endStroke", drawn);
      p.off();
    };
  }, []);

  const clear = () => {
    pad.current?.clear();
    setState({ kind: "empty" });
    onChange(undefined);
  };

  /** Upload what the canvas shows now: strokes, or a typed name. */
  const save = async () => {
    const el = canvas.current;
    if (!el) return;
    if (!upload) {
      setState({ kind: "error", message: "Signatures cannot be saved here yet." });
      return;
    }
    setState({ kind: "saving" });
    const blob = await canvasBlob(el);
    const result = blob
      ? await upload(q.id, new File([blob], "signature.png", { type: "image/png" }))
      : { ok: false as const, message: "Could not read the signature. Try again." };
    if (result.ok) {
      onChange(result.id);
      setState({ kind: "saved" });
    } else setState({ kind: "error", message: result.message });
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
    void save();
  };

  return (
    <div className="grid max-w-md gap-3">
      <canvas
        ref={canvas}
        role="img"
        aria-labelledby={labelId}
        aria-describedby={describedBy}
        className="h-40 w-full touch-none rounded-xl border-2 border-input bg-card font-serif text-foreground"
      />
      <div className="flex flex-wrap items-center gap-2">
        <Button type="button" variant="outline" className="h-11" onClick={clear}>
          Clear
        </Button>
        <Button
          type="button"
          className="h-11"
          disabled={state.kind === "empty" || state.kind === "saving" || state.kind === "saved"}
          onClick={() => void save()}
        >
          {state.kind === "saving" ? "Saving…" : "Use this signature"}
        </Button>
        {state.kind === "saved" ? (
          <span className="flex items-center gap-1 text-sm">
            <CheckIcon aria-hidden className="size-4" /> Signature saved
          </span>
        ) : null}
      </div>
      <div className="grid gap-1.5">
        <Label htmlFor={`${inputId}-typed`}>Or type your name to sign</Label>
        <div className="flex gap-2">
          <Input
            id={`${inputId}-typed`}
            autoComplete="name"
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
      <p aria-live="polite" className="text-sm text-destructive">
        {state.kind === "error" ? state.message : ""}
      </p>
    </div>
  );
}
