// A guide's text as lines to read: one kind of bullet, a sign in its place where the line has one; and as steps to do,
// without those that only say to go where the page says to go next (core/act-route.ts). No NSH in it.
import type { LinkedPiece } from "./facts";

type Said = Exclude<LinkedPiece, { br: true }>;
export type Line = Said[];

const BULLET = /^(\s*)[•·・▸]\s*/;
/** What comes before the steps under it: "（城镇）", "[Town]". */
const HEAD = /^\s*[（(【].*[）)】]\s*[:：]?\s*$/;
const GO = /前往|返回|이동|돌아가|\b(?:go|head|return|take)\b/i;

const words = (line: Line) => line.map((p) => ("text" in p ? p.text : "")).join("");
const blank = (line: Line) => !line.some((p) => "mark" in p) && !words(line).trim();

/** A guide's text's lines, each bullet the same, none before a sign. */
export function linesOf(all: LinkedPiece[]): Line[] {
  const out: Line[] = [[]];
  for (const p of all) {
    if ("br" in p) out.push([]);
    else out.at(-1)!.push(p);
  }
  return out.map((line) => {
    const i = line.findIndex((p) => "mark" in p || p.text.trim());
    const p = line[i];
    if (!p || !("text" in p) || !BULLET.test(p.text)) return line;
    const after = line[i + 1];
    const signed = !!after && "mark" in after && !p.text.replace(BULLET, "");
    return line.with(i, { ...p, text: p.text.replace(BULLET, signed ? "$1" : "$1• ") });
  });
}

/** The areas a line only says to go to; none where it says more than that. */
export const goesTo = (line: Line): string[] => (GO.test(words(line)) && !/[，,；;]|\band\b/.test(words(line)) ? line.flatMap((p) => ("to" in p && p.to ? [p.to] : [])) : []);

/** The steps of an objective: without those that only go to one of `said`, and what headed only such; bulleted when there
 * are several, or none. */
export function stepsOf(all: LinkedPiece[], said: ReadonlySet<string> = new Set()): Line[] {
  const kept = linesOf(all).filter((line) => {
    const to = goesTo(line);
    return !blank(line) && !(to.length && to.every((id) => said.has(id)));
  });
  const head = (line: Line | undefined) => !line || (HEAD.test(words(line)) && !line.some((p) => "mark" in p));
  const lines = kept.filter((line, i) => !head(line) || !head(kept[i + 1]));
  const steps = lines.filter((line) => !head(line)).length;
  return lines.map((line) => {
    const i = line.findIndex((p) => "mark" in p || p.text.trim());
    const p = line[i];
    // a sign stands for the bullet; a note ("※", "- ") and a heading have none
    if (head(line) || !p || !("text" in p) || /^\s*(?:※|- )/.test(p.text)) return line;
    const text = p.text.replace(BULLET, "").trimStart();
    return line.with(i, { ...p, text: steps > 1 && text ? `• ${text}` : text });
  });
}
