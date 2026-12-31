// Path of Building's coloured text: `^7`, `^xRRGGBB` (and go-pob's `^#RRGGBB`) switch the colour of what follows.
// The colours are POB's game data (rarity, damage type, stat colours), drawn as data, as in POB.
import { Text } from "nsh";
import { tr } from "./i18n";

const DIGITS: Record<string, string> = {
  "0": "#000000", "1": "#FF0000", "2": "#00FF00", "3": "#0000FF", "4": "#FFFF00",
  "5": "#FF00FF", "6": "#00FFFF", "7": "#FFFFFF", "8": "#B2B2B2", "9": "#666666",
};

/** The elements in POBT's colours (theme.json's `element-*`, for the dark theme POB's texts are drawn on) in place of POB's
 * own: fire red, cold ice blue, lightning electric blue, chaos violet; and mana a plain blue, which POB's leans to violet. */
const ELEMENTS: Record<string, string> = { B97123: "#D2452D", "3F6DB3": "#C6E7F3", ADAA47: "#4C8DFF", D02090: "#8D55C4", "7070FF": "#3D8BFF" };

export type Run = { text: string; color?: string };

/** `s` split into runs of one colour each. */
export function colorRuns(s: string): Run[] {
  const runs: Run[] = [];
  const re = /\^(?:x([0-9A-Fa-f]{6})|#([0-9A-Fa-f]{6})|([0-9]))/g;
  let color: string | undefined;
  let last = 0;
  for (const m of s.matchAll(re)) {
    if (m.index! > last) runs.push({ text: s.slice(last, m.index), color });
    const hex = m[1] ?? m[2];
    color = hex ? (ELEMENTS[hex.toUpperCase()] ?? `#${hex}`) : DIGITS[m[3]!];
    last = m.index! + m[0].length;
  }
  if (last < s.length) runs.push({ text: s.slice(last), color });
  return runs;
}

/** POB text without its colour codes. */
export const plain = (s: string) => colorRuns(s).map((r) => r.text).join("");

/** `runs` without the spaces at either end of the line (POB indents some lines to leave room for an icon). */
function trimmed(runs: Run[]): Run[] {
  const out = runs.map((r) => ({ ...r }));
  const first = out.find((r) => r.text.trim());
  const last = [...out].reverse().find((r) => r.text.trim());
  if (first) first.text = first.text.trimStart();
  if (last) last.text = last.text.trimEnd();
  return out.filter((r) => r.text);
}

/** An affix's blue, light enough to read at length on the dark (POB's #8888FF is not). */
const AFFIX = "#AEB4FF";
/** The runs of an item's line with its numbers apart, for them to stand out: what an affix is worth is read first. */
function numbered(runs: Run[]): (Run & { number?: boolean })[] {
  return runs.flatMap((r) => {
    const affix = r.color?.toUpperCase() === "#8888FF";
    return r.text
      .split(/([+\-−]?\d[\d.,]*%?)/)
      .filter(Boolean)
      .map((text) => ({ text, color: affix ? AFFIX : r.color, number: /\d/.test(text) }));
  });
}

/** A line of POB text in its colours (white, POB's default, as the theme's foreground), translated unless `raw`;
 * `trim`: without the spaces at its ends (a centred line); `affixes`: an item's line, its numbers standing out. */
export function ColoredText(props: { text: string; raw?: boolean; trim?: boolean; affixes?: boolean; class?: string }) {
  const runs = (): (Run & { number?: boolean })[] => {
    const r = colorRuns(props.raw ? props.text : tr(props.text));
    const all = props.trim ? trimmed(r) : r;
    return props.affixes ? numbered(all) : all;
  };
  return (
    // The caller's size wins: two sizes in one class list would not say which applies.
    <Text class={`${/\btext-(xs|sm|base|lg|xl|\d?xl)\b/.test(props.class ?? "") ? "" : "text-sm "}text-foreground ${props.class ?? ""}`}>
      <Each of={runs()}>
        {(r) => (
          <Text style={{ ...(r().number ? { fontWeight: "700" as const } : {}), ...(r().number && r().color === AFFIX ? { color: "#FFFFFF" } : r().color && r().color !== "#FFFFFF" ? { color: r().color } : {}) }}>{r().text}</Text>
        )}
      </Each>
    </Text>
  );
}
