import { expect, test } from "bun:test";
import { parseItem } from "../item";
import { plainCopy, pobText, wearable, wordsAsked, wordsOf } from "../worn";

const WORDS: Record<string, string> = {
  红玉戒指: "Ruby Ring",
  "+30% 火焰抗性": "+30% to Fire Resistance",
  "+78 最大生命": "+78 to maximum Life",
  "法术伤害提高 20%": "20% increased Spell Damage",
  "被击中时有 10% 的几率\n获得护体": "10% chance to gain Fortify when Hit",
};
const english = (w: string) => WORDS[w];
const RING = [
  "物品类别: 戒指", "稀 有 度: 稀有", "末日之环", "红玉戒指", "--------", "品质: +20% (augmented)", "--------", "需求:", "等级: 68", "--------", "物品等级: 81", "--------",
  "{ 基底属性 — 元素, 火焰, 抗性 }", "+30(20-30)% 火焰抗性 (implicit)", "--------",
  '{ 前缀属性 "丰饶的" (等阶: 3) — 生命 }', "+78(70-79) 最大生命", '{ 工艺属性 "法师的" }', "法术伤害提高 20(18-22)%", '{ 后缀属性 "某" (等阶: 1) }', "被击中时有 10(5-10)% 的几率", "获得护体", "--------", "已腐化",
].join("\r\n");

test("a Chinese copy as Path of Building writes the item", () => {
  const item = parseItem(RING)!;
  expect(wordsAsked(RING, item)).toContain("+78 最大生命");
  expect(wordsAsked(RING, item)).toContain("被击中时有 10% 的几率\n获得护体");
  const r = pobText(RING, item, english)!;
  expect(r.unread).toBe(0);
  expect(r.text.split("\n")).toEqual([
    "Rarity: RARE", "Item", "Ruby Ring", "Item Level: 81", "Quality: 20", "Implicits: 1", "+30% to Fire Resistance",
    "+78 to maximum Life", "{crafted}20% increased Spell Damage", "10% chance to gain Fortify when Hit", "Corrupted",
  ]);
});

test("a mod the dictionary has none for is counted, a story is not; a base it has none for is no item", () => {
  const text = RING.replace("+78(70-79) 最大生命", "没有人听过的 12 个词缀").replace("已腐化", "很久以前\n有一枚戒指");
  expect(pobText(text, parseItem(text)!, english)!.unread).toBe(1);
  const plain = "物品类别: 戒指\n稀有度: 稀有\n末日之环\n红玉戒指\n--------\n物品等级: 81\n--------\n+78 最大生命\n不认识的词缀";
  expect(pobText(plain, parseItem(plain)!, english)!.unread).toBe(1);
  const other = RING.replace("红玉戒指", "无名戒指");
  expect(pobText(other, parseItem(other)!, english)).toBeNull();
  const jewel = "物品类别: 珠宝\n稀有度: 稀有\n末日\n红玉戒指\n--------\n范围: 大\n--------\n物品等级: 81\n--------\n+78 最大生命";
  expect(pobText(jewel, parseItem(jewel)!, english)).toBeNull();
});

test("a magic item's base is found among its affixes' names", () => {
  const text = "物品类别: 戒指\n稀有度: 魔法\n健康的红玉戒指\n--------\n物品等级: 20\n--------\n+78 最大生命";
  expect(pobText(text, parseItem(text)!, english)!.text.split("\n").slice(0, 3)).toEqual(["Rarity: MAGIC", "Ruby Ring", "Item Level: 20"]);
});

test("an English copy is read as it is, without what the patches write in it", () => {
  const text = "Item Class: Rings\nRarity: Rare\nDoom Loop\nRuby Ring ‹172C›\n--------\nItem Level: 81\n--------\n★ [P T1] +78 to maximum Life";
  expect(plainCopy(text)).toBe("Item Class: Rings\nRarity: Rare\nDoom Loop\nRuby Ring\n--------\nItem Level: 81\n--------\n+78 to maximum Life");
  const item = parseItem(text)!;
  expect(wearable(item)).toBe(true);
  expect(wordsOf(item, "poe2")).toBe("");
  expect(wordsOf({ ...item, language: "zh-TW" }, "poe2")).toBeNull();
  expect(wordsOf({ ...item, language: "zh-TW" }, "poe1")).toBe("zh-rTW");
  expect(wordsOf({ ...item, language: "ko" }, "poe1")).toBeNull();
  expect(wearable({ ...item, unidentified: true })).toBe(false);
  expect(wearable({ ...item, rarity: "currency" })).toBe(false);
});
