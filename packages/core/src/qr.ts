// The QR code design's schema and the save check (Phase 5 slice 5). Server side: it builds
// Zod schemas. Drawing and the Zod-free rules are in qr-rules.ts.

import { z } from "zod";
import { hasFeature, type PlanKey } from "./plans.ts";
import {
  colourProblem,
  PLAIN_QR,
  QR_CAPTION_MAX,
  QR_CORNERS,
  QR_DOTS,
  QR_ERRORS,
  type QrStyle as QrStyleShape,
} from "./qr-rules.ts";

const Hex = z
  .string()
  .regex(/^#[0-9a-fA-F]{6}$/, "Use a colour like #1e29aa.")
  .transform((s) => s.toLowerCase());

// Annotated so the schema's output must stay the type qr-rules.ts draws.
export const QrStyle: z.ZodType<QrStyleShape> = z
  .object({
    dots: z.enum(QR_DOTS),
    corners: z.enum(QR_CORNERS),
    dotColor: Hex,
    cornerColor: Hex,
    background: Hex,
    /** Shown in a frame under the code; empty means no frame. */
    caption: z
      .string()
      .trim()
      .max(QR_CAPTION_MAX, `Keep the caption to ${QR_CAPTION_MAX} characters.`)
      .regex(/^[^\p{Cc}]*$/u, "The caption cannot have line breaks."),
    /** One of the form's own pictures (upload purpose `picture`), or null. */
    logoId: z.uuid().nullable(),
  })
  .superRefine((s, ctx) => {
    // Zod 4 runs this even when a colour already failed its own check.
    const hex = /^#[0-9a-f]{6}$/;
    if (![s.dotColor, s.cornerColor, s.background].every((c) => hex.test(c))) return;
    for (const key of ["dotColor", "cornerColor"] as const) {
      const problem = colourProblem(s[key], s.background);
      if (problem) ctx.addIssue({ code: "custom", path: [key], message: problem });
    }
  });
export type QrStyle = QrStyleShape;

export const SaveQrStyleInput = z.object({ id: z.uuid(), style: QrStyle.nullable() });

export type QrSaveCheck =
  | { ok: true; id: string; style: QrStyle | null }
  | { ok: false; message: string };

/**
 * The Server Action's checks before it stores anything: the input's shape, then the plan.
 * A style needs `qrStyle`; going back to the plain code (null) never does, so a downgraded
 * workspace can still clear it.
 */
export function checkQrSave(plan: PlanKey, input: unknown): QrSaveCheck {
  const parsed = SaveQrStyleInput.safeParse(input);
  if (!parsed.success) {
    return { ok: false, message: parsed.error.issues[0]?.message ?? "Something is not right." };
  }
  const { id, style } = parsed.data;
  if (style !== null && !hasFeature(plan, "qrStyle")) return { ok: false, message: QR_ERRORS.plan };
  return { ok: true, id, style };
}

/**
 * The style to draw: the saved one only while the plan allows it and it is still valid,
 * otherwise the plain code. A workspace that drops to Free keeps its saved style for later.
 */
export function effectiveQrStyle(plan: PlanKey, saved: unknown): QrStyle {
  if (saved == null || !hasFeature(plan, "qrStyle")) return PLAIN_QR;
  const parsed = QrStyle.safeParse(saved);
  return parsed.success ? parsed.data : PLAIN_QR;
}
