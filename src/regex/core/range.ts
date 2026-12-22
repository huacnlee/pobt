// Numbers as regular expressions, for a mod's least value in the stash search: "45 or more" as `4[5-9]|[5-9]\d|\d{3,}`,
// open above (a catalyst or a corruption can take a value past its tier's), and decimals ("1.5 or more"). The ideas
// follow pob-redux's src/lib/regex/range.ts (MIT); the code is POBT's own. No NSH in it.

/** The digits `from`..9 as a class: "9", "[89]", "[5-9]", "\d". */
function digitsFrom(from: number): string {
  if (from <= 0) return "\\d";
  if (from >= 9) return "9";
  if (from === 8) return "[89]";
  return `[${from}-9]`;
}

/** `n` digits of any kind: "\d", "\d\d", "\d{3}". */
function anyDigits(n: number): string {
  if (n <= 0) return "";
  if (n <= 2) return "\\d".repeat(n);
  return `\\d{${n}}`;
}

/** The alternatives of a whole number of at least `min` (0 or more), each a plain alternative: of its own length
 * (digit by digit: a digit above `min`'s there, any digits after; `min`'s last digit or above), then any longer. Its
 * zeros at the end are any digits ("80": `[89]\d`). */
export function atLeastParts(min: number): string[] {
  const n = Math.max(0, Math.floor(min));
  if (n === 0) return ["\\d+"];
  const d = String(n);
  const head = d.replace(/0+$/, "");
  const zeros = anyDigits(d.length - head.length);
  const parts: string[] = [];
  // the same length: the last digit at or above min's, then each earlier digit above min's (the rest any)
  parts.push(`${head.slice(0, -1)}${digitsFrom(Number(head[head.length - 1]))}${zeros}`);
  for (let i = head.length - 2; i >= 0; i--) {
    const digit = Number(head[i]);
    if (digit < 9) parts.push(`${head.slice(0, i)}${digitsFrom(digit + 1)}${anyDigits(d.length - 1 - i)}`);
  }
  parts.push(`\\d{${d.length + 1},}`);
  return parts;
}

/** A decimal fraction's digits (after the point) of at least `frac` ("5": `[5-9]`, "25": `2[5-9]|[3-9]`), each
 * followed by any more digits. */
function fractionParts(frac: string): string[] {
  const f = frac.replace(/0+$/, "");
  if (!f) return ["\\d*"];
  const parts: string[] = [`${f.slice(0, -1)}${digitsFrom(Number(f[f.length - 1]))}\\d*`];
  for (let i = f.length - 2; i >= 0; i--) {
    const digit = Number(f[i]);
    if (digit < 9) parts.push(`${f.slice(0, i)}${digitsFrom(digit + 1)}\\d*`);
  }
  return parts;
}

/** A number of at least `min` as a regular expression of alternatives (no group around it): whole numbers, or, when
 * the mod's values have decimals, a decimal (its whole part above `min`'s, or the same and its fraction at or above).
 * Matched at a number's start, whatever follows: each alternative takes as many digits as `min` has, or more, so what
 * it matches the start of is at least `min`. */
export function atLeast(min: number, decimal = false): string {
  if (!decimal || Number.isInteger(min)) return atLeastParts(Math.ceil(min)).join("|");
  const whole = Math.floor(min);
  const frac = String(min).split(".")[1] ?? "";
  const above = atLeastParts(whole + 1);
  return [...fractionParts(frac).map((p) => `${whole}\\.${p}`), ...above].join("|");
}

/** Whether `expr` has an alternation outside any group or class, so it needs a group to be one part of more. */
export function hasTopLevelPipe(expr: string): boolean {
  let depth = 0;
  let inClass = false;
  for (let i = 0; i < expr.length; i++) {
    const c = expr[i];
    if (c === "\\") {
      i++;
      continue;
    }
    if (inClass) {
      if (c === "]") inClass = false;
    } else if (c === "[") inClass = true;
    else if (c === "(") depth++;
    else if (c === ")") depth = Math.max(0, depth - 1);
    else if (c === "|" && depth === 0) return true;
  }
  return false;
}

/** `expr` in a group when it is an alternation. */
export const group = (expr: string): string => (hasTopLevelPipe(expr) ? `(${expr})` : expr);
