import {
  FilesDeletePayload,
  FormSnapshotPayload,
  MagicLinkPayload,
  PermanentError,
  SnapshotDeletePayload,
} from "@papertwig/core";
import type { OutboxHandlers, Tx } from "@papertwig/db/outbox";
import { magicLinkEmail, type SendResult } from "@papertwig/email";
import { deleteFilesUnder, type FileStore, formFilesPrefix } from "@papertwig/platform/files";
import { log } from "@papertwig/platform/log";
import { deleteSnapshots, type SnapshotStore, writeSnapshot } from "@papertwig/platform/snapshots";

type Send = (
  message: { from: string; to: string; subject: string; text: string; html: string },
  idempotencyKey: string,
) => Promise<SendResult>;

/** The form's live version, read with the form locked; null when gone or unpublished. */
type ReadLive = (
  tx: Tx,
  workspaceId: string,
  formId: string,
) => Promise<{ versionId: string; schema: unknown } | null>;

// One handler per outbox topic. Each must be safe to run twice for the same job id.
export function createHandlers(deps: {
  send: Send;
  from: string;
  kv: SnapshotStore;
  readLive: ReadLive;
  files: FileStore;
}): OutboxHandlers {
  return {
    // Copies whatever version is live now, so a late, repeated or out-of-order job still
    // writes the right thing. The form stays locked until the outbox transaction commits,
    // after the write (see readSnapshotSource).
    "form.snapshot": async (job, tx) => {
      const parsed = FormSnapshotPayload.safeParse(job.data);
      if (!parsed.success || !job.workspaceId) throw new PermanentError("invalid_payload");
      const live = await deps.readLive(tx, job.workspaceId, parsed.data.formId);
      if (!live) return; // deleted or never published: its delete job cleans up
      await writeSnapshot(deps.kv, live.versionId, live.schema);
    },
    "snapshot.delete": async (job) => {
      const parsed = SnapshotDeletePayload.safeParse(job.data);
      if (!parsed.success) throw new PermanentError("invalid_payload");
      await deleteSnapshots(deps.kv, parsed.data.versionIds);
    },
    // The forms' rows are gone; their files in R2 go by prefix, under the workspace the
    // outbox row names (never one from the payload).
    "files.delete": async (job) => {
      const parsed = FilesDeletePayload.safeParse(job.data);
      if (!parsed.success || !job.workspaceId) throw new PermanentError("invalid_payload");
      for (const formId of parsed.data.formIds) {
        await deleteFilesUnder(deps.files, formFilesPrefix(job.workspaceId, formId));
      }
    },
    "auth.magic_link": async (job) => {
      const parsed = MagicLinkPayload.safeParse(job.data);
      if (!parsed.success) throw new PermanentError("invalid_payload");
      const { email, url } = parsed.data;
      const result = await deps.send(
        { from: deps.from, to: email, ...magicLinkEmail(url) },
        `magic-link/${job.id}`,
      );
      if (result.ok) return;
      // Code and status only: never the address or the link.
      log.warn("email.failed", {
        jobId: job.id,
        code: result.code,
        status: result.status ?? undefined,
        permanent: result.permanent,
      });
      if (result.permanent) throw new PermanentError(result.code);
      throw new Error("email send failed");
    },
  };
}
