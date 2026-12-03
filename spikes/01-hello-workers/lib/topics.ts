// Sample-form topics, in a file with no imports so the client form can use them without
// pulling Zod into the browser bundle (slice 8 finding: importing lib/submission.ts did).
export const TOPICS = ["general", "billing", "bug"] as const;
