import { launcherLatest } from "@/lib/launcher.ts";
import { loadRequestBoard, loadRequestChangelog } from "../../../feedback/board-data";

// GET /embed/feedback/latest: `{ "latest": <newest post's date> | null }` for the feedback
// launcher on a customer's site (Phase 7 slice 9, lib/launcher.ts), from the changelog's KV
// copy. Not found while the board is closed or locked.
export const dynamic = "force-dynamic";

export async function GET(): Promise<Response> {
  return launcherLatest(await loadRequestBoard(), loadRequestChangelog);
}
