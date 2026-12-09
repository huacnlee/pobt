import { expect, test } from "bun:test";
import type { Price } from "../../../market/core/types";
import { parseItem } from "../item";
import { priceOf, tradeQuery } from "../price";

const row = (name: string, kind: Price["kind"], chaos: number, listings = 10, local?: string): Price => ({ name, baseType: name, kind, chaos, listings, local });
const PRICES = [
  row("Divine Orb", "currency", 180, 500, "神圣石"),
  row("Headhunter", "unique", 9000, 40),
  row("Headhunter", "unique", 12000, 2),
  row("Vaal Grace", "gem", 30, 15),
];

test("prices a stack by its name in English or the market's Chinese", () => {
  const en = priceOf(parseItem("Item Class: Stackable Currency\nRarity: Currency\nDivine Orb\n--------\nStack Size: 3/20")!, PRICES)!;
  expect(en.total).toBe(540);
  const zh = priceOf(parseItem("物品类别: 可堆叠通货\n稀 有 度: 通货\n神圣石\n--------\n堆叠数量: 2 / 20")!, PRICES)!;
  expect(zh.total).toBe(360);
});

test("a unique by its variant listed most; a rare by none; the client's words by the names given", () => {
  expect(priceOf(parseItem("Item Class: Belts\nRarity: Unique\nHeadhunter\nLeather Belt")!, PRICES)?.price.chaos).toBe(9000);
  expect(priceOf(parseItem("Item Class: Rings\nRarity: Rare\nDoom Loop\nRuby Ring")!, PRICES)).toBeNull();
  const ko = parseItem("아이템 종류: 화폐\n아이템 희귀도: 화폐\n신성한 오브")!;
  expect(priceOf(ko, PRICES, new Map([["Divine Orb", "신성한 오브"]]))?.price.name).toBe("Divine Orb");
});

test("a trade search by the item's own words, a rare's item level", () => {
  expect(JSON.parse(tradeQuery(parseItem("Item Class: Rings\nRarity: Rare\nDoom Loop\nRuby Ring\n--------\nItem Level: 81")!))).toEqual({
    query: { status: { option: "online" }, type: "Ruby Ring", filters: { misc_filters: { filters: { ilvl: { min: 81 } } } } },
    sort: { price: "asc" },
  });
  expect(JSON.parse(tradeQuery(parseItem("物品类别：腰带\n稀有度：传奇\n猎首\n皮革腰带")!)).query).toMatchObject({ name: "猎首", type: "皮革腰带" });
});
