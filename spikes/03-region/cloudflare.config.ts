import { bindings, defineConfig } from "cf/config";

// Phase 1 slice 5 step 0: one throwaway Worker per Neon region. Deploy with
// `cf deploy -m <region>-<off|on>`, e.g. `-m fra-on`. "on" uses targeted placement
// next to the database's AWS region. Delete everything after the test.
const REGIONS = {
  sg: { hyperdrive: "96557290381b4950912f5981a837546c", aws: "aws:ap-southeast-1" },
  fra: { hyperdrive: "b54eba6229b24914b63863f0e3198a3d", aws: "aws:eu-central-1" },
  use1: { hyperdrive: "52b6621a814c43f982d94ae1b1ee6865", aws: "aws:us-east-1" },
} as const;

export default defineConfig({
  worker: ({ mode }) => {
    const [region, placement] = (mode ?? "").split("-");
    if (!(region === "sg" || region === "fra" || region === "use1") || !(placement === "off" || placement === "on")) {
      throw new Error("Set --mode to <sg|fra|use1>-<off|on>");
    }
    const r = REGIONS[region];
    return {
      name: `papertwig-region-${region}`,
      entrypoint: "./src/index.ts",
      compatibilityDate: "2026-12-03",
      compatibilityFlags: ["nodejs_compat"],
      workersDev: true,
      placement: placement === "on" ? { region: r.aws } : { mode: "off" },
      env: {
        HYPERDRIVE: bindings.hyperdrive({
          id: r.hyperdrive,
          dev: { connectionString: "postgres://postgres:postgres@localhost:5434/papertwig" },
        }),
        REGION: bindings.text(region),
        PLACEMENT: bindings.text(placement),
      },
    };
  },
});
