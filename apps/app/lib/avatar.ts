import { Avatar, Style } from "@dicebear/core/lite";
import sprouts from "@dicebear/styles/sprouts.json" with { type: "json" };
import thumbs from "@dicebear/styles/thumbs.json" with { type: "json" };

// A picture for every account (owner, Phase 2 slice 5): the user's own image when it is an
// https URL (Google's photo), else a DiceBear "Thumbs" avatar (artwork CC0 1.0, code MIT)
// drawn here on the server. Seeded by the user id, never the email: the seed is written
// into the SVG. Nothing is fetched from DiceBear's API. The lite entry skips the schema
// validator; that is safe because the style comes from the pinned package and the only
// option is our own seed.

const style = new Style(thumbs);
const workspaceStyle = new Style(sprouts);

export function avatarSrc(user: { id: string; image: string | null }): string {
  if (user.image && URL.parse(user.image)?.protocol === "https:") return user.image;
  return new Avatar(style, { seed: user.id }).toDataUri();
}

/**
 * A workspace's picture (owner, 2026-12-15): a DiceBear "Sprouts" avatar (artwork CC0 1.0),
 * seeded by the workspace id so a rename keeps it. Drawn here, like the account's.
 */
export function workspaceAvatarSrc(workspaceId: string): string {
  return new Avatar(workspaceStyle, { seed: workspaceId }).toDataUri();
}
