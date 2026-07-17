/**
 * Avatars via DiceBear (MIT-licensed, https://www.dicebear.com/) bundled
 * as an npm dependency and rendered entirely client-side from a seed
 * string — no network call, no image hosting, works with zero internet
 * uplink on a LAN-only setup. A "seed" is just an arbitrary string (we use
 * the username or nickname by default); the same seed always produces the
 * same avatar, so it's stable across sessions without storing an image.
 */
import { createAvatar } from "@dicebear/core";
import { adventurer, bottts, funEmoji, thumbs } from "@dicebear/collection";

export const AVATAR_STYLES = ["adventurer", "bottts", "funEmoji", "thumbs"] as const;
export type AvatarStyle = (typeof AVATAR_STYLES)[number];

const STYLE_MAP = { adventurer, bottts, funEmoji, thumbs } as const;

export const DEFAULT_AVATAR_STYLE: AvatarStyle = "adventurer";

/**
 * Returns a data: URI (SVG) suitable for an <img src>.
 *
 * NOTE: DiceBear 7.x's `Result.toDataUri()` is async (returns a Promise) —
 * `toDataUriSync()` is the synchronous one. Using the async version here
 * silently rendered `<img src="[object Promise]">` (invalid, so no
 * avatars showed up at all) instead of throwing, which made this easy to
 * miss until someone actually looked at the rendered page.
 */
export function avatarDataUri(seed: string, style: AvatarStyle = DEFAULT_AVATAR_STYLE): string {
  const collection = STYLE_MAP[style] ?? adventurer;
  const avatar = createAvatar(collection, { seed: seed || "vichara" });
  return avatar.toDataUriSync();
}
