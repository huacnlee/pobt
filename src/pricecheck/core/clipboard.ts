export interface Clip {
  sequence: number;
  text: string;
}

/** Windows counts writes even when the item text stays the same. */
export function copiedSince(before: Clip, now: Clip): boolean {
  return !!now.text && (now.text !== before.text || (now.sequence !== 0 && now.sequence !== before.sequence));
}
