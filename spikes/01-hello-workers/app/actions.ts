"use server";

import { z } from "zod";

const EchoInput = z.object({
  text: z.string().trim().min(1, "Enter some text.").max(200, "Use 200 characters or fewer."),
});

export type EchoResult =
  | { ok: true; echo: string; at: string }
  | { ok: false; error: string }
  | null;

export async function echo(_prev: EchoResult, formData: FormData): Promise<EchoResult> {
  const parsed = EchoInput.safeParse({ text: formData.get("text") });
  if (!parsed.success) {
    return { ok: false, error: parsed.error.issues[0]?.message ?? "Invalid input." };
  }
  return { ok: true, echo: parsed.data.text, at: new Date().toISOString() };
}
