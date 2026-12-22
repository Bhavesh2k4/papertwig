import { headers } from "next/headers";
import { cache } from "react";
import { loadWallAt } from "@/lib/wall-source.ts";

/** The wall at this request's host and `wallSlug`, once per request (lib/wall-source.ts). */
export const loadRequestWall = cache(async (wallSlug: string) =>
  loadWallAt((await headers()).get("host"), wallSlug),
);
