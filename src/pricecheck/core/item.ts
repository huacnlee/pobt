// An item as the game copies it (Ctrl+C over an item: its text, in the client's language), read for a price check:
// its class and rarity, its name and base, how many there are, its gem level and quality, its sockets and links,
// whether it is corrupted, mirrored or unidentified, and the lines its mods are among (`stats.ts` reads them). The
// official client's English, Tencent's Simplified Chinese, Traditional Chinese and Korean are read; no NSH in it
// (`bun test src/pricecheck/core`).

export type Rarity = "normal" | "magic" | "rare" | "unique" | "currency" | "gem" | "card" | "other";

export interface CopiedItem {
  /** Its class as the client words it ("Currency", "通货"). */
  itemClass: string;
  rarity: Rarity;
  /** A unique's or a rare's own name; otherwise its name (a currency's, a gem's, a card's). */
  name: string;
  /** Its base ("Rustic Sash"): a unique's and a rare's line under its name; else its name. */
  base: string;
  /** Its stack's size (currency, cards). */
  stack: number;
  /** The most a stack of it holds ("Stack Size: 3/20": 20). */
  stackMax?: number;
  itemLevel?: number;
  gemLevel?: number;
  quality?: number;
  corrupted: boolean;
  mirrored: boolean;
  unidentified: boolean;
  /** Its sockets, and the most of them linked (Path of Exile's "R-G-B B": 4 and 3). */
  sockets?: number;
  links?: number;
  /** The lines under its name's section: its properties, requirements and mods, as the game wrote them. */
  body: string[];
  /** The language the text is in, by its words. */
  language: "en" | "zh-CN" | "zh-TW" | "ko";
}

const LANGUAGES = [
  {
    language: "en",
    itemClass: "Item Class",
    rarity: "Rarity",
    rarities: { Normal: "normal", Magic: "magic", Rare: "rare", Unique: "unique", Currency: "currency", Gem: "gem", "Divination Card": "card" },
    stack: "Stack Size",
    itemLevel: "Item Level",
    level: "Level",
    quality: "Quality",
    corrupted: "Corrupted",
    mirrored: "Mirrored",
    unidentified: "Unidentified",
    sockets: "Sockets",
  },
  {
    language: "zh-CN",
    itemClass: "物品类别",
    rarity: "稀\\s*有\\s*度",
    rarities: { 普通: "normal", 魔法: "magic", 稀有: "rare", 传奇: "unique", 通货: "currency", 宝石: "gem", 命运卡: "card" },
    stack: "堆叠数量",
    itemLevel: "物品等级",
    level: "等级",
    quality: "品质",
    corrupted: "已腐化",
    mirrored: "已复制",
    unidentified: "未鉴定",
    sockets: "插槽",
  },
  {
    language: "zh-TW",
    itemClass: "物品種類",
    rarity: "稀\\s*有\\s*度",
    rarities: { 普通: "normal", 魔法: "magic", 稀有: "rare", 傳奇: "unique", 通貨: "currency", 寶石: "gem", 命運卡: "card" },
    stack: "堆疊數量",
    itemLevel: "物品等級",
    level: "等級",
    quality: "品質",
    corrupted: "已汙染",
    mirrored: "已複製",
    unidentified: "未鑑定",
    sockets: "插槽",
  },
  {
    language: "ko",
    itemClass: "아이템 종류",
    rarity: "아이템 희귀도",
    rarities: { 일반: "normal", 마법: "magic", 희귀: "rare", 고유: "unique", 화폐: "currency", 젬: "gem", "점술 카드": "card" },
    stack: "중첩 개수",
    itemLevel: "아이템 레벨",
    level: "레벨",
    quality: "퀄리티",
    corrupted: "타락",
    mirrored: "복제된",
    unidentified: "미확인",
    sockets: "소켓",
  },
] as const;

/** A line "Label: value" (an ASCII or a full-width colon) of `label` (a pattern): its value. */
function field(lines: string[], label: string): string | undefined {
  const re = new RegExp(`^${label}\\s*[:：]\\s*(.+)$`);
  for (const l of lines) {
    const m = re.exec(l);
    if (m) return m[1].trim();
  }
  return undefined;
}

/** The sockets and the largest linked group of a "Sockets" line ("R-G-B B": 4, 3). */
function socketsOf(value: string | undefined): { sockets?: number; links?: number } {
  if (!value) return {};
  const groups = value.split(/\s+/).filter(Boolean).map((g) => g.split("-").filter(Boolean).length);
  if (!groups.length) return {};
  return { sockets: groups.reduce((a, b) => a + b, 0), links: Math.max(...groups) };
}

const firstNumber = (s: string | undefined) => {
  const m = s ? /(\d+(?:\.\d+)?)/.exec(s.replace(/[,，\s]/g, "")) : null;
  return m ? Number(m[1]) : undefined;
};

/** Whether `s` is a price as the price patches write one: `<1` or a number, then a unit (`1.5E`, `<1C`, `12d`). */
const isPrice = (s: string) => /^(<1|\d+(\.\d+)?)[CDEcde]$/.test(s);

/** `name` without the price a price patch wrote into the game's names (the Price patch tab's `神圣石 ‹172C›`, and
 * poe2_price's `混沌石=1.5E`, `[1.5E|贪婪之触]`, `名字[<<1.5E>>]`, `名字<<[1.5E]>>`, `名字 [1.5E]`), as the game
 * names it: what the trade site knows. The same as ext/pobt-native/src/patch/names.rs's `strip`. */
export function unlabeled(name: string): string {
  let s = name;
  for (;;) {
    const before = s;
    const open = s.lastIndexOf("‹");
    if (open >= 0 && s.endsWith("›")) s = s.slice(0, open).trimEnd();
    const eq = s.lastIndexOf("=");
    if (eq >= 0 && isPrice(s.slice(eq + 1))) s = s.slice(0, eq);
    if (s.startsWith("[") && s.endsWith("]")) {
      const bar = s.indexOf("|");
      if (bar > 0 && (isPrice(s.slice(1, bar)) || s.slice(1, bar) === "?")) s = s.slice(bar + 1, -1);
    }
    for (const [o, c] of [["[<<", ">>]"], ["<<[", "]>>"], [" [", "]"]]) {
      if (!s.endsWith(c)) continue;
      const at = s.lastIndexOf(o);
      if (at >= 0 && isPrice(s.slice(at + o.length, s.length - c.length))) s = s.slice(0, at);
    }
    if (s === before) return s;
  }
}

/** The item `text` is a copy of; null when it is not one (a copy of something else). */
export function parseItem(text: string): CopiedItem | null {
  const lines = text
    .replace(/\r/g, "")
    .split("\n")
    .map((l) => l.trim());
  for (const L of LANGUAGES) {
    const itemClass = field(lines, L.itemClass);
    const rarityText = field(lines, L.rarity);
    if (itemClass === undefined || rarityText === undefined) continue;
    const rarity: Rarity = (L.rarities as Record<string, Rarity>)[rarityText] ?? "other";
    // the name: the lines after the rarity's, up to the first separator
    const at = lines.findIndex((l) => new RegExp(`^${L.rarity}\\s*[:：]`).test(l));
    const head: string[] = [];
    // a price patch's price dropped: on the name's line, or on a line of its own under it (`[1.5E]`)
    for (let i = at + 1; i < lines.length && !/^-{4,}$/.test(lines[i]); i++) {
      const line = unlabeled(lines[i]);
      if (line && !(line.startsWith("[") && line.endsWith("]") && isPrice(line.slice(1, -1)))) head.push(line);
    }
    if (!head.length) return null;
    const named = rarity === "unique" || rarity === "rare";
    const name = head[0];
    const base = named && head[1] ? head[1] : name;
    const stackSize = field(lines, L.stack)?.split(/[/／]/);
    const stack = firstNumber(stackSize?.[0]) ?? 1;
    const stackMax = firstNumber(stackSize?.[1]);
    const gemLevel = rarity === "gem" ? firstNumber(field(lines, L.level)) : undefined;
    const quality = firstNumber(field(lines, L.quality));
    const end = lines.findIndex((l, i) => i > at && /^-{4,}$/.test(l));
    const body = end < 0 ? [] : lines.slice(end + 1).filter((l) => l && !/^-{4,}$/.test(l));
    return {
      itemClass,
      rarity,
      name,
      base,
      stack,
      stackMax,
      itemLevel: firstNumber(field(lines, L.itemLevel)),
      gemLevel,
      quality,
      corrupted: lines.includes(L.corrupted),
      mirrored: lines.includes(L.mirrored),
      unidentified: lines.includes(L.unidentified),
      ...socketsOf(field(lines, L.sockets)),
      body,
      language: L.language,
    };
  }
  return null;
}
