// Who takes the payments, as people read it on the Plan page (Dodo is our merchant of
// record). Changing the payment provider changes this line (ARCHITECTURE.md, "Changing the
// payment provider"); the legal pages are edited apart.
export const PROCESSOR_NAME = "Dodo Payments";
export const PROCESSOR_NOTE = `Payments are processed by ${PROCESSOR_NAME}, our merchant of record.`;
