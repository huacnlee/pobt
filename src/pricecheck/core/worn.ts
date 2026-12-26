// A copied item in the words Path of Building reads, to try it on the build open (service/pricetry.lua): the English copy
// as it is but for what price and mod patches write in it; Tencent's Chinese, and the official client's Traditional
// Chinese of Path of Exile, written as Path of Building writes an item, its names and mods in English by the dictionary
// (`Pob.itemEnglish`), the mods the dictionary has none for counted. No NSH in it (`bun test src/pricecheck/core`).
import { stripModPatch } from "../../patch/core";
import { type CopiedItem, unlabeled } from "./item";
import { headOf, plainLine } from "./stats";

const RULE = /^-{4,}$/;
/** What an item is besides its mods, as each Chinese client says it, and Path of Building; "" what it does not count. */
const STATES: Record<string, string> = {
  已腐化: "Corrupted", 已汙染: "Corrupted",
  已复制: "Mirrored", 已複製: "Mirrored",
  分裂物品: "", 已分裂: "", 忆境物品: "", 塑界者物品: "", 裂界者物品: "", 圣战者物品: "", 救赎者物品: "", 狩猎者物品: "", 督军物品: "",
  // Traditional Chinese
  破裂物品: "", 已分離: "", 塑者之物: "", 尊師之物: "", 聖戰軍王物品: "", 救贖者物品: "", 狩獵者物品: "", 總督軍物品: "",
};
/** A line's mark, and Path of Building's. */
const MARKS: [RegExp, string][] = [
  [/\s*[(（](?:implicit|固定)[)）]$/, "implicit"],
  [/\s*[(（](?:crafted|工艺|工藝)[)）]$/, "crafted"],
  [/\s*[(（](?:enchant|附魔)[)）]$/, "enchant"],
  [/\s*[(（](?:rune|符文)[)）]$/, "rune"],
  [/\s*[(（](?:fractured|破裂)[)）]$/, "fractured"],
  [/\s*[(（](?:desecrated|亵渎)[)）]$/, "desecrated"],
];
/** The marks Path of Building counts among an item's implicits. */
const FIRST = ["enchant", "rune", "implicit"];

/** The client (a `trs` folder) whose words `item` of `game` is put in English by: "" for English, null for one no
 * dictionary is sure of (Korean's, and Traditional Chinese's for Path of Exile 2). */
export function wordsOf(item: CopiedItem, game: "poe1" | "poe2"): string | null {
  if (item.language === "en") return "";
  if (item.language === "zh-CN") return "zh-rCN";
  if (item.language === "zh-TW" && game === "poe1") return "zh-rTW";
  return null;
}

/** An item the build could wear: with a rarity items worn have, identified. */
export const wearable = (item: CopiedItem) => ["normal", "magic", "rare", "unique"].includes(item.rarity) && !item.unidentified;

/** The English copy `text` without what the patches wrote in it. */
export function plainCopy(text: string): string {
  let head = true;
  return text
    .replace(/\r/g, "")
    .split("\n")
    .map((l) => {
      const line = l.trim();
      if (RULE.test(line)) head = false;
      return head ? unlabeled(line) : stripModPatch(line);
    })
    .join("\n");
}

/** A mod's line: what its mark or its head says it is, and whether it is surely a mod. */
interface Line {
  text: string;
  mark: string;
  sure: boolean;
}

const LEVEL = /^物品等[级級]\s*[:：]\s*(\d+)/;
const SOCKETS = /^插槽\s*[:：]\s*(.+)$/;
const RADIUS = /^(?:范围|範圍|半径|半徑)\s*[:：]/;

/** The sections of lines a Chinese copy's mods are among: those after its item level. */
function sections(text: string): Line[][] {
  const all: string[][] = [[]];
  for (const l of text.replace(/\r/g, "").split("\n").map((l) => stripModPatch(l.trim()))) {
    if (RULE.test(l)) all.push([]);
    else if (l) all[all.length - 1].push(l);
  }
  const level = all.findIndex((s) => s.some((l) => LEVEL.test(l)));
  if (level < 0) return [];
  return all.slice(level + 1).map((lines) => {
    let mark = "";
    let sure = false;
    return lines.flatMap((line) => {
      const head = headOf(line);
      if (head) {
        mark = head.kinds[0] === "explicit" ? "" : head.kinds[0];
        sure = true;
        return [];
      }
      let words = plainLine(line);
      for (const [re, name] of MARKS) if (re.test(words)) return [{ text: words.replace(re, ""), mark: name, sure: true }];
      return [{ text: words, mark, sure }];
    });
  });
}

/** The name of a normal or magic item without its first `n` characters, down to two: its base is the longest the
 * dictionary has. */
const tails = (name: string) => Array.from({ length: Math.max(1, name.length - 1) }, (_, n) => name.slice(n).trim());

/** Everything of the Chinese copy `text` (`item`) to ask the dictionary for: its names, its lines, and those of two or
 * three lines together (a mod worded over them). */
export function wordsAsked(text: string, item: CopiedItem): string[] {
  const asked = item.rarity === "unique" ? [item.name, item.base] : item.rarity === "rare" ? [item.base] : tails(item.name);
  for (const s of sections(text)) for (let i = 0; i < s.length; i++) for (let n = 1; n <= 3 && i + n <= s.length; n++) asked.push(s.slice(i, i + n).map((l) => l.text).join("\n"));
  return [...new Set(asked)];
}

/** The Chinese copy `text` (`item`) as Path of Building writes an item, `english` the dictionary's words, and how many of
 * its mods the dictionary has none for; null when its base has none, or its text does not say all of it (a jewel's
 * radius). */
export function pobText(text: string, item: CopiedItem, english: (words: string) => string | null | undefined): { text: string; unread: number } | null {
  if (text.split("\n").some((l) => RADIUS.test(l.trim()))) return null;
  const base = item.rarity === "unique" || item.rarity === "rare" ? english(item.base) : tails(item.name).map(english).find(Boolean);
  if (!base) return null;
  const first: string[] = [];
  const mods: string[] = [];
  const states: string[] = [];
  let unread = 0;
  for (const s of sections(text)) {
    let read = false;
    const missed: Line[] = [];
    for (let i = 0; i < s.length; i++) {
      const line = s[i];
      const state = STATES[line.text];
      if (state !== undefined) {
        if (state) states.push(state);
        continue;
      }
      let words: string | null | undefined;
      let n = 1;
      for (; n <= 3 && i + n <= s.length; n++) if ((words = english(s.slice(i, i + n).map((l) => l.text).join("\n")))) break;
      if (!words) {
        missed.push(line);
        continue;
      }
      read = true;
      i += n - 1;
      const prefix = line.mark === "rune" ? "{enchant}{rune}" : line.mark && line.mark !== "implicit" ? `{${line.mark}}` : "";
      for (const l of words.split("\n")) (FIRST.includes(line.mark) ? first : mods).push(prefix + l);
    }
    // a line of no mod's section without a number is the item's story, or how it is used
    unread += missed.filter((l) => l.sure || read || /\d/.test(l.text)).length;
  }
  const sockets = text.split("\n").map((l) => SOCKETS.exec(l.trim())?.[1]).find(Boolean);
  const out = [
    `Rarity: ${item.rarity.toUpperCase()}`,
    ...(item.rarity === "unique" ? [english(item.name) ?? "Item"] : item.rarity === "rare" ? ["Item"] : []),
    base,
    ...(item.itemLevel ? [`Item Level: ${item.itemLevel}`] : []),
    ...(item.quality ? [`Quality: ${item.quality}`] : []),
    ...(sockets ? [`Sockets: ${sockets}`] : []),
    `Implicits: ${first.length}`,
    ...first,
    ...mods,
    ...states,
  ];
  return { text: out.join("\n"), unread };
}
