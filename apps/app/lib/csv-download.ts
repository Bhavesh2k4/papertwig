import { BOM, type Cell, csvLines } from "@papertwig/core/csv";
import type { Db } from "@papertwig/db/outbox";
import { log } from "@papertwig/platform/log";
import { streamWithDb } from "./server.ts";

/**
 * A CSV download streamed batch by batch (Phase 5 slice 3): the byte order mark and the
 * header first, then each batch's rows as the browser reads them, so a large form is never
 * held in memory. `batch` gives the next rows and whether they were the last. A failure
 * part way errors the download (the browser shows it failed) and is logged with the form
 * id only; at the end the count is logged. no-store keeps answers and emails out of caches.
 */
export function csvDownload(input: {
  fileName: string;
  header: Cell[];
  batch: (db: Db) => Promise<{ rows: Cell[][]; last: boolean }>;
  event: string;
  formId: string;
}): Response {
  let started = false;
  let finished = false;
  let count = 0;
  const body = streamWithDb(
    async (db) => {
      if (!started) {
        started = true;
        return BOM + csvLines([input.header]);
      }
      if (finished) {
        log.info(`${input.event}.exported`, { formId: input.formId, count });
        return null;
      }
      const { rows, last } = await input.batch(db);
      count += rows.length;
      finished = last;
      return csvLines(rows);
    },
    (err) =>
      log.error(`${input.event}.export_failed`, {
        formId: input.formId,
        count,
        error: err instanceof Error ? err.name : "unknown",
      }),
  );
  return new Response(body, {
    headers: {
      "content-type": "text/csv; charset=utf-8",
      "content-disposition": `attachment; filename="${input.fileName}"`,
      "cache-control": "no-store",
      "x-content-type-options": "nosniff",
    },
  });
}
