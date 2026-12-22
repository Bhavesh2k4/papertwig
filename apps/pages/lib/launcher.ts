// The feedback launcher's question to the pages host (Phase 7 slice 9): is the board open,
// and when was its newest post? The embed loader on a customer's site (apps/widget) asks
// `/embed/feedback/latest` before it shows its button. Any site may read the answer (it
// names only a date), and browsers keep it 5 minutes, the copies' own freshness. A
// closed or locked board is not found, also with these headers, so the loader shows nothing.

const HEADERS = {
  "access-control-allow-origin": "*",
  "cache-control": "public, max-age=300",
};

type Board = { projectSlug: string; snapshot: { state: string } };

export async function launcherLatest(
  board: Board | null,
  loadPosts: (projectSlug: string) => Promise<readonly { publishedAt: string }[]>,
): Promise<Response> {
  if (!board || board.snapshot.state === "locked") {
    return Response.json({ error: "not_found" }, { status: 404, headers: HEADERS });
  }
  const [newest] = await loadPosts(board.projectSlug);
  return Response.json({ latest: newest?.publishedAt ?? null }, { headers: HEADERS });
}
