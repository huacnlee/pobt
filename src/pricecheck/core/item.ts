// An item as the game copies it (Ctrl+C over an item: its text, in the client's language), read for a price check:
// its class and rarity, its name and base, how many there are, its gem level and quality, its sockets and links,
// whether it is corrupted, mirrored or unidentified, and the lines its mods are among (`stats.ts` reads them). The
// official client's English, Tencent's Simplified Chinese, Traditional Chinese and Korean are read; in English and
// Tencent's Chinese also its class as the trade site's category, its influences, whether it is fractured, split or
// synthesised, its defences, and a weapon's damage per second as the trade site counts it (at 20% quality).
// An item of the official client's Traditional Chinese is searched on the official site in English: its names as the
// dictionary has them (`siteNamed`). No NSH in it (`bun test src/pricecheck/core`).
import { stripModPatch } from "../../patch/core";

export type Rarity = "normal" | "magic" | "rare" | "unique" | "currency" | "gem" | "card" | "other";

/** The languages a copied item can be in. */
export type ItemLanguage = "en" | "zh-CN" | "zh-TW" | "ko";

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
  /** The trade site's category of its class ("armour.chest"), when it has one. */
  category?: string;
  fractured: boolean;
  split: boolean;
  synthesised: boolean;
  /** Its influences, as the site's filters name them ("shaper", "elder", "crusader"…). */
  influences: string[];
  /** Its armour, evasion rating, energy shield and ward, those it has. */
  defences: Partial<Record<"ar" | "ev" | "es" | "ward", number>>;
  /** A weapon's damage per second (all, physical, elemental), attacks per second and critical strike chance (%). */
  weapon?: { dps: number; pdps: number; edps: number; aps: number; crit?: number };
  /** The language the text is in, by its words. */
  language: ItemLanguage;
  /** Its names as the trade site it is searched on names them when the site's words are not its client's (the
   * official site's English, for the official client's Traditional Chinese: `siteNamed`), and the names it is
   * searched by that the dictionary has none for. */
  site?: { language: ItemLanguage; name: string; base: string; missing: string[] };
}

/** The clients whose items are searched on a site in other words, and that site's language and the dictionary (a
 * `trs` folder) their names and mods are put in its words by: the official client's Traditional Chinese on the
 * official site, which takes English (Garena's realm has its own site, in Traditional Chinese; Tencent's and Kakao's
 * clients play on their own realms' sites). */
export const SITE_WORDS: Partial<Record<CopiedItem["language"], { site: CopiedItem["language"]; trs: string }>> = {
  "zh-TW": { site: "en", trs: "zh-rTW" },
};

/** The names a search of `item` names it by (`searchOf`'s): a unique's name and base, a rare's base, another's name (a
 * currency's, a gem's, a normal item's); none of a magic item, whose name is its base among its affixes'. */
export function searchedNames(item: CopiedItem): string[] {
  if (item.rarity === "magic") return [];
  if (item.rarity === "rare") return [item.base];
  if (item.rarity === "unique") return item.name === item.base ? [item.name] : [item.name, item.base];
  return [item.name];
}

/** `item` named as a site in `language` names it: `words` are its `searchedNames` in those words (null where the
 * dictionary has none, kept as `missing`). */
export function siteNamed(item: CopiedItem, language: CopiedItem["language"], words: (string | null)[]): CopiedItem {
  const names = searchedNames(item);
  const of = (name: string) => words[names.indexOf(name)] ?? name;
  const missing = names.filter((_, i) => !words[i]);
  return { ...item, site: { language, name: of(item.name), base: of(item.base), missing } };
}

/** What a client words an item's lines with; `rarity` is a pattern. */
interface Wording {
  language: ItemLanguage;
  itemClass: string;
  rarity: string;
  rarities: Record<string, Rarity>;
  stack: string;
  itemLevel: string;
  level: string;
  quality: string;
  corrupted: string;
  mirrored: string;
  unidentified: string;
  sockets: string;
}

const LANGUAGES: Wording[] = [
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
];

/** What English and Tencent's Chinese copies word an item's other properties with. */
const MORE: Partial<Record<CopiedItem["language"], {
  defences: Record<"ar" | "ev" | "es" | "ward", string>;
  physical: string;
  /** Elemental damage: Path of Exile's one line, or Path of Exile 2's each element's own. */
  elemental: string[];
  chaos: string;
  aps: string;
  crit: string;
  fractured: string;
  split: string;
  synthesised: string;
  influences: Record<string, string>;
}>> = {
  en: {
    defences: { ar: "Armour", ev: "Evasion Rating", es: "Energy Shield", ward: "Ward" },
    physical: "Physical Damage",
    elemental: ["Elemental Damage", "Fire Damage", "Cold Damage", "Lightning Damage"],
    chaos: "Chaos Damage",
    aps: "Attacks per Second",
    // Path of Exile 2's "Critical Hit Chance"
    crit: "Critical (?:Strike|Hit) Chance",
    fractured: "Fractured Item",
    split: "Split",
    synthesised: "Synthesised Item",
    influences: { "Shaper Item": "shaper", "Elder Item": "elder", "Crusader Item": "crusader", "Redeemer Item": "redeemer", "Hunter Item": "hunter", "Warlord Item": "warlord" },
  },
  "zh-CN": {
    defences: { ar: "护甲", ev: "闪避值", es: "能量护盾", ward: "结界" },
    physical: "物理伤害",
    elemental: ["元素伤害", "火焰伤害", "冰霜伤害", "闪电伤害"],
    chaos: "混沌伤害",
    aps: "每秒攻击次数",
    // Path of Exile 2's "暴击率"
    crit: "(?:攻击)?暴击率",
    fractured: "分裂物品",
    split: "已分裂",
    synthesised: "忆境物品",
    influences: { 塑界者物品: "shaper", 裂界者物品: "elder", 圣战者物品: "crusader", 救赎者物品: "redeemer", 狩猎者物品: "hunter", 督军物品: "warlord" },
  },
};

/** The trade site's categories of the items' classes, by the class's English and Tencent's words. */
const CATEGORIES: Record<string, string> = {
  "Body Armours": "armour.chest", 胸甲: "armour.chest",
  Helmets: "armour.helmet", 头部: "armour.helmet",
  Gloves: "armour.gloves", 手套: "armour.gloves",
  Boots: "armour.boots", 鞋子: "armour.boots",
  Shields: "armour.shield", 盾: "armour.shield",
  Quivers: "armour.quiver", 箭袋: "armour.quiver",
  Rings: "accessory.ring", 戒指: "accessory.ring",
  Amulets: "accessory.amulet", 项链: "accessory.amulet",
  Belts: "accessory.belt", 腰带: "accessory.belt",
  Claws: "weapon.claw", 爪: "weapon.claw",
  Daggers: "weapon.basedagger", 匕首: "weapon.basedagger",
  "Rune Daggers": "weapon.runedagger", 符文匕首: "weapon.runedagger",
  "One Hand Swords": "weapon.onesword", 单手剑: "weapon.onesword",
  "Thrusting One Hand Swords": "weapon.onesword", 细剑: "weapon.onesword",
  "One Hand Axes": "weapon.oneaxe", 单手斧: "weapon.oneaxe",
  "One Hand Maces": "weapon.onemace", 单手锤: "weapon.onemace",
  Sceptres: "weapon.sceptre", 短杖: "weapon.sceptre",
  Wands: "weapon.wand", 法杖: "weapon.wand",
  Bows: "weapon.bow", 弓: "weapon.bow",
  Staves: "weapon.basestaff", 长杖: "weapon.basestaff",
  Warstaves: "weapon.warstaff", 战杖: "weapon.warstaff",
  "Two Hand Swords": "weapon.twosword", 双手剑: "weapon.twosword",
  "Two Hand Axes": "weapon.twoaxe", 双手斧: "weapon.twoaxe",
  "Two Hand Maces": "weapon.twomace", 双手锤: "weapon.twomace",
  Jewels: "jewel", 珠宝: "jewel",
  "Abyss Jewels": "jewel.abyss", 深渊珠宝: "jewel.abyss",
};

/** The average of each "low-high" range of a damage line ("185-329 (augmented), 10-20"), added up. */
function damageOf(value: string | undefined): number {
  if (!value) return 0;
  let sum = 0;
  for (const m of value.matchAll(/(\d+(?:\.\d+)?)\s*-\s*(\d+(?:\.\d+)?)/g)) sum += (Number(m[1]) + Number(m[2])) / 2;
  return sum;
}

const round1 = (n: number) => Math.round(n * 10) / 10;

/** A weapon's damage per second as the trade site counts it, its physical damage at 20% quality when its quality is
 * less (the physical damage's increases `increased` %, its mods'). */
export function weaponDps(w: { physical: number; elemental: number; chaos: number; aps: number }, quality: number, increased: number) {
  const q20 = quality < 20 ? (100 + increased + 20) / (100 + increased + quality) : 1;
  const pdps = w.physical * q20 * w.aps;
  const edps = w.elemental * w.aps;
  return { pdps: round1(pdps), edps: round1(edps), dps: round1(pdps + edps + w.chaos * w.aps) };
}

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

/** What the client puts before the name of a normal item, a gem or a map with quality: not in its name on the site. */
const SUPERIOR = /^(?:Superior|优异的|精良的)\s*/;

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
    const rarity: Rarity = L.rarities[rarityText] ?? "other";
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
    const name = rarity === "normal" ? head[0].replace(SUPERIOR, "") : head[0];
    const base = named && head[1] ? head[1] : name;
    const stackSize = field(lines, L.stack)?.split(/[/／]/);
    const stack = firstNumber(stackSize?.[0]) ?? 1;
    const stackMax = firstNumber(stackSize?.[1]);
    const gemLevel = rarity === "gem" ? firstNumber(field(lines, L.level)) : undefined;
    const quality = firstNumber(field(lines, L.quality));
    const end = lines.findIndex((l, i) => i > at && /^-{4,}$/.test(l));
    // a mod patch's mark and tag dropped (`★ [P T1] +120 最大生命`): the mod as the game words it
    const body = end < 0 ? [] : lines.slice(end + 1).filter((l) => l && !/^-{4,}$/.test(l)).map(stripModPatch);
    const more = MORE[L.language];
    const defences: CopiedItem["defences"] = {};
    let weapon: CopiedItem["weapon"];
    if (more) {
      for (const [key, label] of Object.entries(more.defences) as ["ar" | "ev" | "es" | "ward", string][]) {
        const v = firstNumber(field(lines, label));
        if (v) defences[key] = v;
      }
      const aps = firstNumber(field(lines, more.aps));
      if (aps) {
        const w = { physical: damageOf(field(lines, more.physical)), elemental: more.elemental.reduce((sum, label) => sum + damageOf(field(lines, label)), 0), chaos: damageOf(field(lines, more.chaos)), aps };
        // the physical damage the item's mods increase: as they are, its quality's apart
        const increased = body.map((l) => /^(\d+)(?:\([^)]*\))?%\s*increased Physical Damage$|^物理伤害提高\s*(\d+)(?:\([^)]*\))?%$/.exec(l)).reduce((sum, m) => sum + (m ? Number(m[1] ?? m[2]) : 0), 0);
        weapon = { ...weaponDps(w, quality ?? 0, increased), aps, crit: firstNumber(field(lines, more.crit)) };
      }
    }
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
      category: CATEGORIES[itemClass],
      fractured: !!more && lines.includes(more.fractured),
      split: !!more && lines.includes(more.split),
      synthesised: !!more && lines.includes(more.synthesised),
      influences: more ? lines.flatMap((l) => (more.influences[l] ? [more.influences[l]] : [])) : [],
      defences,
      weapon,
    };
  }
  return null;
}
