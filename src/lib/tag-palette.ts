// Curated palette for tag colours. Hex codes pre-vetted for contrast on
// the app's near-black background — saturated 500-level Tailwind colours
// across hue space, no muddy yellows or low-contrast pastels.
//
// We store the hex string in `tags.color`, but new tags only get colours
// chosen from this list. Existing tags with off-palette colours still
// render correctly — paletteIndexOf() returns -1 for them and the picker
// shows them as "custom" without breaking.

export const TAG_PALETTE = [
  '#ef4444', // red-500
  '#f97316', // orange-500
  '#eab308', // yellow-500
  '#22c55e', // green-500
  '#06b6d4', // cyan-500
  '#3b82f6', // blue-500
  '#8b5cf6', // violet-500
  '#ec4899', // pink-500
] as const;

export type TagColor = (typeof TAG_PALETTE)[number];

export function paletteIndexOf(color: string | null): number {
  if (!color) return -1;
  return (TAG_PALETTE as readonly string[]).indexOf(color);
}

export function defaultTagColor(): TagColor {
  return TAG_PALETTE[0];
}
