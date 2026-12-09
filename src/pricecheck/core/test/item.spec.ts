import { expect, test } from "bun:test";
import { parseItem, unlabeled } from "../item";

test("reads the official client's English copy of a currency, a unique, a rare and a gem", () => {
  expect(parseItem("Item Class: Stackable Currency\nRarity: Currency\nDivine Orb\n--------\nStack Size: 3/20\n--------\nRandomises the numeric values")).toMatchObject({
    rarity: "currency",
    name: "Divine Orb",
    base: "Divine Orb",
    stack: 3,
    stackMax: 20,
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
  expect(parseItem("物品类别: 可堆叠通货\n稀 有 度: 通货\n神圣石\n--------\n堆叠数量: 12 / 20")).toMatchObject({ rarity: "currency", name: "神圣石", stack: 12, stackMax: 20, language: "zh-CN" });
  expect(parseItem("物品类别：腰带\n稀有度：传奇\n猎首\n皮革腰带\n--------\n物品等级：84")).toMatchObject({ rarity: "unique", name: "猎首", base: "皮革腰带", itemLevel: 84 });
  expect(parseItem("아이템 종류: 화폐\n아이템 희귀도: 화폐\n신성한 오브\n--------\n중첩 개수: 2/20")).toMatchObject({ rarity: "currency", name: "신성한 오브", stack: 2, language: "ko" });
});

test("a Tencent rare as its client copies it: its sockets, links and mods' lines", () => {
  const text = [
    "物品类别: 胸甲",
    "稀 有 度: 稀有",
    "末日 外衣",
    "圣者链甲",
    "--------",
    "护甲: 520 (augmented)",
    "--------",
    "需求:",
    "等级: 68",
    "--------",
    "插槽: R-R-G-B B",
    "--------",
    "物品等级: 84",
    "--------",
    "+92 最大生命",
    "+40% 火焰抗性",
    "--------",
    "已复制",
  ].join("\r\n");
  const item = parseItem(text)!;
  expect(item).toMatchObject({ rarity: "rare", name: "末日 外衣", base: "圣者链甲", itemLevel: 84, sockets: 5, links: 4, mirrored: true, corrupted: false, language: "zh-CN" });
  expect(item.body).toContain("+92 最大生命");
  expect(item.body).toContain("+40% 火焰抗性");
  expect(item.body).not.toContain("--------");
});

test("anything else copied is no item", () => {
  expect(parseItem("hello world")).toBeNull();
  expect(parseItem("")).toBeNull();
});

test("the price a price patch wrote into the game's names is no part of the item", () => {
  for (const [patched, name] of [
    ["神圣石 ‹447C›", "神圣石"],
    ["混沌石 ‹1C› ‹2C›", "混沌石"],
    ["混沌石=1.5E", "混沌石"],
    ["混沌石=<1C", "混沌石"],
    ["[12D|贪婪之触]", "贪婪之触"],
    ["Headhunter[<<3.2D>>]", "Headhunter"],
    ["Headhunter<<[3.2D]>>", "Headhunter"],
    ["Orb of Alchemy", "Orb of Alchemy"],
    ["1=2", "1=2"],
    ["[Sic|est]", "[Sic|est]"],
  ])
    expect(unlabeled(patched)).toBe(name);
  // a unique patched: its name and base as the game names them
  const unique = parseItem(["Item Class: Belts", "Rarity: Unique", "Headhunter ‹3D›", "Leather Belt", "--------", "Item Level: 84"].join("\n"))!;
  expect(unique).toMatchObject({ name: "Headhunter", base: "Leather Belt" });
  // a currency patched, its price on a line of its own
  const orb = parseItem(["Item Class: Stackable Currency", "Rarity: Currency", "Divine Orb", "[172C]", "--------", "Stack Size: 3/20"].join("\n"))!;
  expect(orb).toMatchObject({ name: "Divine Orb", base: "Divine Orb", stack: 3 });
});

test("a mod patch's mark and tag are no part of a copied mod", () => {
  const item = parseItem(["物品类别: 戒指", "稀 有 度: 稀有", "末日之环", "红玉戒指", "--------", "物品等级: 81", "--------", "★ [P T1] +78 最大生命", "[S T3] +40% 火焰抗性"].join("\n"))!;
  expect(item.body).toContain("+78 最大生命");
  expect(item.body).toContain("+40% 火焰抗性");
});
