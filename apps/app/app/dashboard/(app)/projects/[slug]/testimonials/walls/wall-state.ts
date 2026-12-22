import type { WallField } from "@papertwig/core/testimonial-wall";

// What the wall form's Server Actions return (Phase 8 slice 7). A "use server" file may
// export only async functions, so the type and the starting value live here.
export type WallFormState = {
  status: "idle" | "error" | "done";
  /** An error about the whole form, such as a wall that no longer exists. */
  message?: string;
  fields?: Partial<Record<WallField, string>>;
};

export const initialWallState: WallFormState = { status: "idle" };
