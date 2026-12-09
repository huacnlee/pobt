import { expect, test } from "bun:test";
import { parseItem } from "../item";

test("reads the official client's English copy of a currency, a unique, a rare and a gem", () => {
  expect(parseItem("Item Class: Stackable Currency\nRarity: Currency\nDivine Orb\n--------\nStack Size: 3/20\n--------\nRandomises the numeric values")).toMatchObject({
    rarity: "currency",
    name: "Divine Orb",
    base: "Divine Orb",
    stack: 3,
    language: "en",
  });
  expect(parseItem("Item Class: Belts\nRarity: Unique\nHeadhunter\nLeather Belt\n--------\nItem Level: 84\n--------\nCorrupted")).toMatchObject({
    rarity: "unique",
    name: "Headhunter",
    base: "Leather Belt",
    itemLevel: 84,
    corrupted: true,
  });
  expect(parseItem("Item Class: Rings\nRarity: Rare\nDoom Loop\nRuby Ring\n--------\nItem Level: 81")).toMatchObject({ rarity: "rare", name: "Doom Loop", base: "Ruby Ring", itemLevel: 81 });
  expect(parseItem("Item Class: Skill Gems\nRarity: Gem\nVaal Grace\n--------\nLevel: 21 (Max)\nQuality: +20% (augmented)")).toMatchObject({ rarity: "gem", gemLevel: 21, quality: 20 });
});

test("reads Tencent's Chinese, a full-width colon or spaced 稀 有 度 alike, and Korean", () => {
  expect(parseItem("物品类别: 可堆叠通货\n稀 有 度: 通货\n神圣石\n--------\n堆叠数量: 12 / 20")).toMatchObject({ rarity: "currency", name: "神圣石", stack: 12, language: "zh-CN" });
  expect(parseItem("物品类别：腰带\n稀有度：传奇\n猎首\n皮革腰带\n--------\n物品等级：84")).toMatchObject({ rarity: "unique", name: "猎首", base: "皮革腰带", itemLevel: 84 });
  expect(parseItem("아이템 종류: 화폐\n아이템 희귀도: 화폐\n신성한 오브\n--------\n중첩 개수: 2/20")).toMatchObject({ rarity: "currency", name: "신성한 오브", stack: 2, language: "ko" });
});

test("anything else copied is no item", () => {
  expect(parseItem("hello world")).toBeNull();
  expect(parseItem("")).toBeNull();
});
