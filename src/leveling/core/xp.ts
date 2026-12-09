// How much of an area's experience a character gets, by the game's experience penalty: none while the area's level is
// within a safe distance of the character's (3, and one more every 16 levels), less and less beyond it. Both games
// count it the same way in the campaign.

/** How far an area's level may be from the character's before experience drops. */
export const safeZone = (charLevel: number) => 3 + Math.floor(charLevel / 16);

/** The share (0.01 to 1) of an area's experience a character of `charLevel` gets in an area of `areaLevel`. */
export function xpMultiplier(charLevel: number, areaLevel: number): number {
  const over = Math.max(Math.abs(charLevel - areaLevel) - safeZone(charLevel), 0);
  const m = Math.pow((charLevel + 5) / (charLevel + 5 + Math.pow(over, 2.5)), 1.5);
  return Math.max(0.01, Math.min(1, m));
}

/** What an area is worth to a character: `best` an area at or a little over the character's level (no penalty, and
 * the most experience a monster gives), `fine` in the safe zone, `low` (the area is too low) or `high` (too high)
 * once experience drops. */
export type XpRating = "best" | "fine" | "low" | "high";

export function xpRating(charLevel: number, areaLevel: number): XpRating {
  const diff = areaLevel - charLevel;
  if (Math.abs(diff) > safeZone(charLevel)) return diff < 0 ? "low" : "high";
  return diff >= 0 && diff <= safeZone(charLevel) - 1 ? "best" : "fine";
}
