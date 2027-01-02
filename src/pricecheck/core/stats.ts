// An item's mods read as the trade site's stats: each line of a copied item is put in
// the shape the site words its stats in (its numbers as "#", a "+" before one dropped) and looked up among the site's
// stats (`/api/trade/data/stats`, as Path of Building keeps them) in the client's words: the official site's English,
// Tencent's Chinese, the official client's Traditional Chinese (the dictionary's, by the stat's English: an item of
// that client is searched on the official site). A line the site words the other way ("reduced" where it says
// "increased", 降低 for 提高) is its
// stat with the value negated. A line's mark (" (implicit)", " (crafted)") says which kind of stat it is; a line with
// none is an explicit one, else what the site has. The game's advanced copy (Ctrl+Alt+C) heads each mod with what it
// is (`{ Prefix Modifier "Hale" (Tier: 2) — Life }`, Tencent's `{ 基底属性 — 生命 }`) and writes each roll's range
// after it (`123(90-130)%`): its kind and tier come from the head, its range is dropped from the line; a mod worded
// over two lines is read whole. Each mod keeps every kind the site has its stat as (explicit, fractured, enchant…), to
// be searched as another. No NSH in it.

/** A stat of the trade site, as `Pob.tradeSiteStats` gives it: its id, English text, type, and Tencent's wordings of it
 * (its site's, then the others its items say it with), and the official client's Traditional Chinese ones (`tw`, "#"
 * for the values). */
export interface SiteStat {
  id: string;
  text: string;
  type: string;
  zh?: string[];
  tw?: string[];
}

/** A kind of stat the site has a mod's stat as, and its id there. */
export interface StatOption {
  type: string;
  id: string;
}

/** A mod of the item as a filter of the search: its stat, the line it is, its value, the range searched. */
export interface ModFilter {
  id: string;
  /** The line as the item says it (its rolls' ranges dropped). */
  text: string;
  type: string;
  /** The site's English text of its stat ("+# to maximum Life"), what the pseudo totals are made of. */
  stat: string;
  /** Its value (the average of a range's, "Adds 10 to 20": 15); null for a stat without a number. */
  value: number | null;
  min: number | null;
  max: number | null;
  /** Whether the search asks for it. */
  on: boolean;
  /** The kinds of stat the site has it as, its own first. */
  options?: StatOption[];
  /** Its tier, as the advanced copy says it (1 the best). */
  tier?: number;
  /** The least and most its value rolls, as the advanced copy says them; none for a value that does not vary. */
  roll?: { min: number; max: number };
  /** A pseudo total's key (its words: `price.pseudo.<key>`). */
  key?: string;
}

const NUMBER = /[+-]?\d+(?:\.\d+)?/g;

/** The shape of a stat's text or of a line: its numbers as "#", with no sign before one. */
export const shapeOf = (s: string) => s.replace(NUMBER, "#").replace(/[+-]#/g, "#").replace(/\s+/g, " ").trim();

/** The words a site writes a stat with, then the ones a line may say instead (the value negated). */
const OPPOSITES: [string, string][] = [
  ["increased", "reduced"],
  ["more", "less"],
  ["提高", "降低"],
  ["增加", "减少"],
  ["延长", "缩短"],
  ["加快", "减慢"],
  ["扩大", "缩小"],
  // the official client's Traditional Chinese
  ["增加", "減少"],
  ["更多", "更少"],
];

/** A line's mark, the kinds of stat it may be (the likeliest first). */
const MARKS: [RegExp, string[]][] = [
  [/\s*[(（](?:implicit|固定)[)）]$/, ["implicit"]],
  [/\s*[(（](?:crafted|工艺)[)）]$/, ["crafted"]],
  [/\s*[(（](?:enchant|附魔)[)）]$/, ["enchant"]],
  [/\s*[(（](?:fractured|破裂)[)）]$/, ["fractured", "explicit"]],
  [/\s*[(（](?:scourge|灾魇)[)）]$/, ["scourge"]],
  // Path of Exile 2's: a desecrated mod is searched among every item's explicit ones, a rune's apart
  [/\s*[(（](?:desecrated|亵渎|褻瀆)[)）]$/, ["explicit", "desecrated"]],
  [/\s*[(（]rune[)）]$/, ["augment"]],
];
const UNMARKED = ["explicit", "implicit", "crafted", "enchant", "fractured"];

/** What an advanced copy's head says a mod is: the kinds of stat it is, and its tier. */
export interface ModHead {
  kinds: string[];
  tier?: number;
  /** Which of the item's affixes it takes. */
  affix?: "prefix" | "suffix";
}

/** The head of a mod in the advanced copy (`{ … }`), or null for another line. */
export function headOf(line: string): ModHead | null {
  const m = /^\{(.*)\}$/.exec(line.trim());
  if (!m) return null;
  const words = m[1].split(/\s[—–-]\s/)[0];
  const tier = /(?:Tier|Rank|阶级|阶|等阶|级别|階層|階級)\s*[:：]?\s*(\d+)/.exec(words);
  const kinds = /Implicit|基底|固定/.test(words)
    ? ["implicit"]
    : /Enchant|附魔/.test(words)
      ? ["enchant"]
      : /Crafted|工艺|大师|工藝/.test(words)
        ? ["crafted"]
        : /Fractured|破裂|分裂/.test(words)
          ? ["fractured", "explicit"]
          : /Scourge|灾魇/.test(words)
            ? ["scourge"]
            : ["explicit"];
  const affix = /Prefix|前缀|前綴/.test(words) ? "prefix" : /Suffix|后缀|後綴/.test(words) ? "suffix" : undefined;
  return { kinds, tier: tier ? Number(tier[1]) : undefined, ...(affix && { affix }) };
}

/** A line of the advanced copy as the plain copy says it: each roll's range (`123(90-130)`) and the note on a value
 * that does not scale (" — Unscalable Value", " — 数值不可调整") dropped. */
export const plainLine = (line: string) =>
  line
    // Path of Exile 2's clients put a space before it (`50 (47-59)`)
    .replace(/(\d) ?\((?:[+-]?\d+(?:\.\d+)?)(?:-[+-]?\d+(?:\.\d+)?)?\)/g, "$1")
    .replace(/\s+[—–]\s+(?:Unscalable Value|数值不可调整)$/, "")
    .trim();

/** A line's value: the average of its numbers ("Adds 10 to 20": 15). */
const valueOf = (text: string): number | null => {
  const numbers = (text.match(NUMBER) ?? []).map(Number);
  return numbers.length ? numbers.reduce((a, b) => a + b, 0) / numbers.length : null;
};

/** The least and most the value of an advanced copy's line rolls (`Adds 12(10-14) to 20(18-22)`: 14 to 18), or null
 * when it says none. */
export function rollOf(line: string): { min: number; max: number } | null {
  const RANGE = /[+-]?\d+(?:\.\d+)? ?\(([+-]?\d+(?:\.\d+)?)-([+-]?\d+(?:\.\d+)?)\)/g;
  if (!RANGE.test(line)) return null;
  const ends = ["$1", "$2"].map((end) => valueOf(plainLine(line.replace(RANGE, end)))!);
  const min = Math.min(...ends);
  const max = Math.max(...ends);
  return min === max ? null : { min, max };
}

/** The site's stats by their shape, in one language's words. */
export class StatIndex {
  private byShape = new Map<string, SiteStat[]>();
  private all: SiteStat[];

  /** The stats of `stats` in `language`'s words: "en" the English, "zh-CN" Tencent's, "zh-TW" the official client's;
   * any other has none. */
  constructor(stats: SiteStat[], language: string) {
    this.all = stats;
    for (const s of stats) {
      if (s.type === "pseudo") continue;
      const texts = language === "en" ? [s.text] : language === "zh-CN" ? (s.zh ?? []) : language === "zh-TW" ? (s.tw ?? []) : [];
      for (const text of texts) {
        const key = shapeOf(text);
        const list = this.byShape.get(key);
        if (!list) this.byShape.set(key, [s]);
        else if (!list.includes(s)) list.push(s);
      }
    }
  }

  get size() {
    return this.byShape.size;
  }

  /** The site's stat of `type` worded `text` in English ("+# total maximum Life", "pseudo"). */
  statOf(text: string, type: string): SiteStat | undefined {
    return this.all.find((s) => s.type === type && s.text === text);
  }

  /** The site's stat of the id `id`. */
  statBy(id: string): SiteStat | undefined {
    return this.all.find((s) => s.id === id);
  }

  /** The stat `line` is (of the kinds its mark, or its head's `kinds`, say), its value: null when the site has none it
   * is. */
  match(line: string, kindsOf?: string[]): ModFilter | null {
    let kinds = kindsOf ?? UNMARKED;
    let text = plainLine(line);
    for (const [mark, k] of MARKS) {
      if (mark.test(text)) {
        text = text.replace(mark, "");
        kinds = k;
        break;
      }
    }
    const value = valueOf(text);
    const range = rollOf(line);
    const tries: { shape: string; sign: number }[] = [{ shape: shapeOf(text), sign: 1 }];
    for (const [said, other] of OPPOSITES) if (text.includes(other)) tries.push({ shape: shapeOf(text.replace(other, said)), sign: -1 });
    for (const { shape, sign } of tries) {
      const found = this.byShape.get(shape);
      if (!found) continue;
      const stat = kinds.map((k) => found.find((s) => s.type === k)).find(Boolean);
      if (!stat) continue;
      const v = value === null ? null : Math.round(value * sign * 100) / 100;
      const options = [stat, ...found.filter((s) => s !== stat && UNMARKED.includes(s.type))].map((s) => ({ type: s.type, id: s.id }));
      const roll = range && (sign > 0 ? range : { min: -range.max, max: -range.min });
      // a negated value ("10% reduced Mana Cost": -10) is as good as it is or lower
      return { id: stat.id, text: text.replace(/\n/g, " "), type: stat.type, stat: stat.text, value: v, min: sign > 0 ? v : null, max: sign > 0 ? null : v, on: false, options, ...(roll && { roll }) };
    }
    return null;
  }

  /** The mods of an item's lines, each stat once; a mod worded over two or three lines read whole. */
  mods(lines: string[]): ModFilter[] {
    const out: ModFilter[] = [];
    let head: ModHead | null = null;
    for (let i = 0; i < lines.length; i++) {
      const h = headOf(lines[i]);
      if (h) {
        head = h;
        continue;
      }
      let m = this.match(lines[i], head?.kinds);
      // a mod worded over the next lines of its head
      for (let more = 1; !m && head && more <= 2 && i + more < lines.length && !headOf(lines[i + more]); more++) {
        m = this.match(lines.slice(i, i + more + 1).join("\n"), head.kinds);
        if (m) i += more;
      }
      if (m && head?.tier !== undefined) m.tier = head.tier;
      const found = m;
      if (found && !out.some((o) => o.id === found.id)) out.push(found);
    }
    return out;
  }
}
