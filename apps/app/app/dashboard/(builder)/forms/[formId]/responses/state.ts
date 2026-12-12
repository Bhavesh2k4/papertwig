// What responsesAction returns. A "use server" file may export only async functions, so
// the type and the starting value live here.
export type ResponsesState = { status: "idle" | "error" | "done"; message?: string };

export const initialResponsesState: ResponsesState = { status: "idle" };
