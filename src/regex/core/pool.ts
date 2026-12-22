// The mods an item base can roll, as Path of Building has them (ext/pobt-native/src/service/regex.lua: English, each
// tier's lines with their value ranges, "+(40-49) to maximum Life"), and in the words of the game client the stash is
// searched in (the line's words from ext/pobt-native/src/mod_texts.rs): what the search's regex must tell apart. No NSH
// in it (`bun test src/regex/core`).
import properties from "./properties.json";

/** An item's properties as Path of Building writes them in English, a line of each ("Armour: 500"): in the client's
 * words (as the pool's lines are given them), lines of the item the regex must not match. */
export const PROPERTY_LINES: string[] = properties;

export type Game = "poe1" | "poe2";

/** A game client's language: the official client's English, Tencent's Simplified Chinese, Traditional Chinese (the
 * official client's or Garena's), Kakao's Korean. */
export type ClientLanguage = "en" | "zh-CN" | "zh-TW" | "ko";

/** The `trs` folder a client language's words are in ("" for English). */
export const TRS_FOLDER: Record<ClientLanguage, string> = { en: "", "zh-CN": "zh-rCN", "zh-TW": "zh-rTW", ko: "ko-KR" };

/** A tier of a mod (one of PoB's mods): its id, its affix's name, the item level it rolls from, its lines. */
export interface PoolTier {
  id: string;
  affix: string;
  level: number;
  lines: string[];
}

/** A prefix's or suffix's group of the same stats, its tiers best first. */
export interface PoolFamily {
  id: string;
  kind: "prefix" | "suffix";
  group: string;
  tiers: PoolTier[];
}

/** The mods of a base (`regex.pool`), in English. */
export interface Pool {
  base: string;
  type: string;
  implicits: string[];
  families: PoolFamily[];
}

/** A family in the client's words: its tiers' lines (null where the client's words are not known). */
export interface ClientFamily {
  id: string;
  kind: "prefix" | "suffix";
  /** Its best tier's lines in English, as PoB writes them. */
  english: string[];
  /** Each tier's lines in the client's words, best first. */
  tiers: string[][];
  /** Whether a line of it has no words in the client's language: it cannot be searched for. */
  missing: boolean;
}

/** A base's mods in a client's words, with the item's other text a regex must not match. */
export interface ClientPool {
  game: Game;
  language: ClientLanguage;
  base: string;
  families: ClientFamily[];
  /** The item's other lines: its base, its implicits, the client's words for its properties; and, in English, the
   * affixes' names a magic item's name is made of. */
  noise: string[];
}

/** The words a client copies an item's head with (as the price check reads them: src/pricecheck/core/item.ts), a line
 * of each: what any item of the stash says besides its mods and properties. */
const HEAD: Record<ClientLanguage, string[]> = {
  en: ["Item Class: ", "Rarity: Rare", "Rarity: Magic", "Rarity: Normal", "Rarity: Unique", "Item Level: 84", "Quality: +20%", "Level: 80", "Corrupted", "Mirrored", "Unidentified", "Sockets: R-G-B"],
  "zh-CN": ["物品类别: ", "稀 有 度: 稀有", "稀 有 度: 魔法", "稀 有 度: 普通", "稀 有 度: 传奇", "物品等级: 84", "品质: +20%", "等级: 80", "已腐化", "已复制", "未鉴定", "插槽: R-G-B"],
  "zh-TW": ["物品種類: ", "稀有度: 稀有", "稀有度: 魔法", "稀有度: 普通", "稀有度: 傳奇", "物品等級: 84", "品質: +20%", "等級: 80", "已汙染", "已複製", "未鑑定", "插槽: R-G-B"],
  ko: ["아이템 종류: ", "아이템 희귀도: 희귀", "아이템 희귀도: 마법", "아이템 희귀도: 일반", "아이템 희귀도: 고유", "아이템 레벨: 84", "퀄리티: +20%", "레벨: 80", "타락", "복제된", "미확인", "소켓: R-G-B"],
};

/** `pool` in the words of `language`'s client: `words` gives a line's or name's, and `PROPERTY_LINES`' (null when it
 * has none). */
export function clientPool(pool: Pool, game: Game, language: ClientLanguage, words: (english: string) => string | null | undefined): ClientPool {
  const say = (en: string) => (language === "en" ? en : (words(en) ?? null));
  const families = pool.families.map((f): ClientFamily => {
    let missing = false;
    const tiers = f.tiers.map((t) =>
      t.lines.map((l) => {
        const w = say(l);
        if (w === null) missing = true;
        return w ?? l;
      }),
    );
    return { id: f.id, kind: f.kind, english: f.tiers[0]?.lines ?? [], tiers, missing };
  });
  const base = say(pool.base) ?? pool.base;
  const implicits = pool.implicits.map((l) => say(l)).filter((l): l is string => !!l);
  const affixes = language === "en" ? [...new Set(pool.families.flatMap((f) => f.tiers.map((t) => t.affix)).filter(Boolean))] : [];
  const props = PROPERTY_LINES.map((l) => say(l)).filter((l): l is string => !!l);
  return { game, language, base, families, noise: [base, ...implicits.flatMap(lineSamples), ...HEAD[language], ...props, ...affixes] };
}

/** A number or a value range in a line: "(40-49)", "+12" without its sign, "48.1". */
export const NUMBER = /\((-?\d+(?:\.\d+)?)-(-?\d+(?:\.\d+)?)\)|\d+(?:\.\d+)?/g;

/** A hole of a line: where it is, its text, and its least and greatest value. */
export interface Hole {
  start: number;
  end: number;
  lo: number;
  hi: number;
  decimal: boolean;
}

/** The numbers and value ranges of `line`, in order. */
export function holes(line: string): Hole[] {
  const out: Hole[] = [];
  for (const m of line.matchAll(NUMBER)) {
    const lo = Number(m[1] ?? m[0]);
    const hi = Number(m[2] ?? m[0]);
    out.push({ start: m.index!, end: m.index! + m[0].length, lo: Math.min(lo, hi), hi: Math.max(lo, hi), decimal: m[0].includes(".") });
  }
  return out;
}

/** `line` with its holes as `#`: its words, what every tier of it shares. */
export const template = (line: string): string => line.replace(NUMBER, "#");

/** `line` with each hole given a value by `value` (its index, the hole): the text an item shows. */
export function filled(line: string, value: (i: number, h: Hole) => string): string {
  let out = "";
  let at = 0;
  holes(line).forEach((h, i) => {
    out += line.slice(at, h.start) + value(i, h);
    at = h.end;
  });
  return out + line.slice(at);
}

/** A number as an item writes it. */
export const numberText = (n: number): string => String(Number(n.toFixed(2)));

/** The texts an item with `line` may show: its holes at their least, and at their greatest. */
export function lineSamples(line: string): string[] {
  const lo = filled(line, (_, h) => numberText(h.lo));
  const hi = filled(line, (_, h) => numberText(h.hi));
  return lo === hi ? [lo] : [lo, hi];
}

/** A family's least and greatest value of its line `index`'s first number, over its tiers; whether any is a decimal. */
export function valueSpan(f: ClientFamily, index: number): { lo: number; hi: number; decimal: boolean } | null {
  let lo = Infinity;
  let hi = -Infinity;
  let decimal = false;
  for (const tier of f.tiers) {
    const h = holes(tier[index] ?? "")[0];
    if (!h) continue;
    lo = Math.min(lo, h.lo);
    hi = Math.max(hi, h.hi);
    decimal ||= h.decimal;
  }
  return lo === Infinity ? null : { lo, hi, decimal };
}
