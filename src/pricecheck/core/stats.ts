// An item's mods read as the trade site's stats, Awakened PoE Trade's way (MIT): each line of a copied item is put in
// the shape the site words its stats in (its numbers as "#", a "+" before one dropped) and looked up among the site's
// stats (`/api/trade/data/stats`, as Path of Building keeps them) in the client's words: the official site's English,
// Tencent's Chinese. A line the site words the other way ("reduced" where it says "increased", 降低 for 提高) is its
// stat with the value negated. A line's mark (" (implicit)", " (crafted)") says which kind of stat it is; a line with
// none is an explicit one, else what the site has. No NSH in it.

/** A stat of the trade site, as `Pob.tradeSiteStats` gives it: its id, English text, type, and Tencent's wordings of it
 * (its site's, then the others its items say it with). */
export interface SiteStat {
  id: string;
  text: string;
  type: string;
  zh?: string[];
}

/** A mod of the item as a filter of the search: its stat, the line it is, its value, the range searched. */
export interface ModFilter {
  id: string;
  /** The line as the item says it. */
  text: string;
  type: string;
  /** Its value (the average of a range's, "Adds 10 to 20": 15); null for a stat without a number. */
  value: number | null;
  min: number | null;
  max: number | null;
  /** Whether the search asks for it. */
  on: boolean;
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
];

/** A line's mark, the kinds of stat it may be (the likeliest first). */
const MARKS: [RegExp, string[]][] = [
  [/\s*[(（](?:implicit|固定)[)）]$/, ["implicit"]],
  [/\s*[(（](?:crafted|工艺)[)）]$/, ["crafted"]],
  [/\s*[(（](?:enchant|附魔)[)）]$/, ["enchant"]],
  [/\s*[(（](?:fractured|破裂)[)）]$/, ["fractured", "explicit"]],
  [/\s*[(（](?:scourge|灾魇)[)）]$/, ["scourge"]],
];
const UNMARKED = ["explicit", "implicit", "crafted", "enchant", "fractured"];

/** The site's stats by their shape, in one language's words. */
export class StatIndex {
  private byShape = new Map<string, SiteStat[]>();

  /** The stats of `stats` in `language`'s words: "en" the English, "zh-CN" Tencent's; any other has none. */
  constructor(stats: SiteStat[], language: string) {
    for (const s of stats) {
      if (s.type === "pseudo" || s.text.includes("\n")) continue;
      const texts = language === "en" ? [s.text] : language === "zh-CN" ? (s.zh ?? []) : [];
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

  /** The stat `line` is (of the kind its mark says), its value: null when the site has none it is. */
  match(line: string): ModFilter | null {
    let kinds = UNMARKED;
    let text = line.trim();
    for (const [mark, k] of MARKS) {
      if (mark.test(text)) {
        text = text.replace(mark, "");
        kinds = k;
        break;
      }
    }
    const numbers = (text.match(NUMBER) ?? []).map(Number);
    const value = numbers.length ? numbers.reduce((a, b) => a + b, 0) / numbers.length : null;
    const tries: { shape: string; sign: number }[] = [{ shape: shapeOf(text), sign: 1 }];
    for (const [said, other] of OPPOSITES) if (text.includes(other)) tries.push({ shape: shapeOf(text.replace(other, said)), sign: -1 });
    for (const { shape, sign } of tries) {
      const found = this.byShape.get(shape);
      if (!found) continue;
      const stat = kinds.map((k) => found.find((s) => s.type === k)).find(Boolean);
      if (!stat) continue;
      const v = value === null ? null : Math.round(value * sign * 100) / 100;
      // a negated value ("10% reduced Mana Cost": -10) is as good as it is or lower
      return { id: stat.id, text: line.trim(), type: stat.type, value: v, min: sign > 0 ? v : null, max: sign > 0 ? null : v, on: false };
    }
    return null;
  }

  /** The mods of an item's lines, each stat once. */
  mods(lines: string[]): ModFilter[] {
    const out: ModFilter[] = [];
    for (const l of lines) {
      const m = this.match(l);
      if (m && !out.some((o) => o.id === m.id)) out.push(m);
    }
    return out;
  }
}
