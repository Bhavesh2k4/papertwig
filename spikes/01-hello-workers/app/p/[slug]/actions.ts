"use server";

import { env } from "cloudflare:workers";
import { headers } from "next/headers";
import { withDb } from "@/db/client.ts";
import { resolveProjectBySlug } from "@/db/projects.ts";
import { insertSubmission } from "@/db/submissions.ts";
import { classifyHost } from "@/lib/host.ts";
import { hostConfig } from "@/lib/spike.ts";
import { handleSubmit, type SubmitResult } from "@/lib/submission.ts";
import { verifyTurnstile } from "@/lib/turnstile.ts";

// Slice 8 sample form. Session, host and workspace are read here, inside the action
// (vinext GHSA-8969-277p-8rrm). The workspace comes from the project row, never the form.
// Logs step timings only, never field values.
export async function submitSample(_prev: SubmitResult, formData: FormData): Promise<Exclude<SubmitResult, null>> {
  const h = await headers();
  const requestId = crypto.randomUUID();
  const t0 = performance.now();
  const db = { lookup: 0, insert: 0 };
  const out = await handleSubmit(formData, {
    verifyHuman: () =>
      verifyTurnstile({
        secret: env.TURNSTILE_SECRET_KEY,
        token: formData.get("cf-turnstile-response"),
        remoteIp: h.get("cf-connecting-ip"),
        expectedHostname: env.TURNSTILE_HOSTNAME,
      }),
    store: async (answers) => {
      const site = classifyHost(h.get("host"), hostConfig());
      if (site.kind !== "pages") return false;
      return withDb(async (conn) => {
        let t = performance.now();
        const project = await resolveProjectBySlug(conn, site.projectSlug);
        db.lookup = performance.now() - t;
        if (!project) return false;
        t = performance.now();
        const row = await insertSubmission(project.workspaceId, conn, project.id, answers);
        db.insert = performance.now() - t;
        return row !== null;
      });
    },
  });
  const r = (n: number | undefined) => (n === undefined ? undefined : Math.round(n));
  console.log(
    JSON.stringify({
      op: "submit.sample",
      requestId,
      step: out.step,
      ms: { total: r(performance.now() - t0), turnstile: r(out.ms.turnstile), store: r(out.ms.store), lookup: r(db.lookup), insert: r(db.insert) },
    }),
  );
  return out.result;
}
