// What removeEntryAction returns when it does not redirect. A "use server" file may export
// only async functions, so the type and the starting value live here.
export type RemoveEntryState = { status: "idle" | "error"; message?: string };

export const initialRemoveEntryState: RemoveEntryState = { status: "idle" };
