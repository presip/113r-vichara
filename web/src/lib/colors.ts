/**
 * Preset color palette users pick from at registration/join — matches the
 * server's default palette in server/app/api/routes/games.py so a guest
 * who doesn't pick one still lands on a color from the same set.
 */
export const COLOR_PALETTE = [
  "#e74c3c", // red
  "#3498db", // blue
  "#f1c40f", // yellow
  "#2ecc71", // green
  "#9b59b6", // purple
  "#e67e22", // orange
  "#1abc9c", // teal
  "#fd79a8", // pink
];

export const DEFAULT_COLOR = COLOR_PALETTE[1];

/** A handful of candidate seeds to offer in an avatar picker gallery. */
export function avatarSeedCandidates(base: string): string[] {
  const cleaned = base.trim() || "vichara";
  return [cleaned, `${cleaned}-2`, `${cleaned}-3`, `${cleaned}-4`, `${cleaned}-5`, `${cleaned}-6`];
}
