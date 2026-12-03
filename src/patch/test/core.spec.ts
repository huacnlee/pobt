import { expect, test } from "bun:test";
import { fromPoe1, fromPoe2, fromPoecurrency, label, uniquesOf, type Unit } from "../core";
import type { Price } from "../../market/core/types";

const POE1: Unit[] = [
  { unit: "C", rate: 1 },
  { unit: "D", rate: 172 },
];

test("a label is in the largest unit worth one, two decimals cut, down to the first digit for little", () => {
  expect(label(447.567, POE1)).toBe("2.6D");
  expect(label(171.99, POE1)).toBe("171.99C");
  expect(label(5, POE1)).toBe("5C");
  expect(label(0.149, POE1)).toBe("0.14C");
  expect(label(0.0042, POE1)).toBe("0.004C");
  expect(label(0.00001, POE1)).toBe(null);
  expect(label(0, POE1)).toBe(null);
});

test("uniques: the version listed most, none listed too few times or priced past the cap", () => {
  const list = [
    { name: "Headhunter", value: 30000, listings: 40 },
    { name: "Headhunter", value: 90000, listings: 3 },
    { name: "Troll", value: 1, listings: 2 },
    { name: "Mirror Bait", value: 900000, listings: 89 },
  ];
  expect(uniquesOf(list, POE1, 86000)).toEqual([{ en: "Headhunter", label: "174.41D", value: 30000 }]);
});

const price = (name: string, chaos: number, kind: Price["kind"] = "currency", listings = 100): Price => ({ name, baseType: name, kind, chaos, listings });

test("Path of Exile 1 from poe.ninja: no chaos orb, a divine in chaos, uniques capped at 500 divines", () => {
  const set = fromPoe1(
    "Covens",
    [price("Chaos Orb", 1), price("Divine Orb", 172), price("Mirror of Kalandra", 172 * 2000), price("Orb of Alteration", 0.14), price("Headhunter", 172 * 600, "unique"), price("Tabula Rasa", 3, "unique"), price("Foulborn Tabula Rasa", 9, "unique")],
    "2026-12-03T00:00:00Z",
  );
  expect(set.items.map(({ value, ...p }) => p)).toEqual([
    { en: "Divine Orb", label: "172C" },
    { en: "Mirror of Kalandra", label: "2000D" },
    { en: "Orb of Alteration", label: "0.14C" },
  ]);
  expect(set.uniques.map(({ value, ...p }) => p)).toEqual([{ en: "Tabula Rasa", label: "3C" }]);
});

test("Path of Exile 2 from poe.ninja: divines made exalted orbs, chaos between them", () => {
  const set = fromPoe2(
    "Forbidden Rites",
    [
      {
        core: { primary: "divine", rates: { exalted: 400, chaos: 13 } },
        items: [
          { id: "divine", name: "Divine Orb" },
          { id: "exalted", name: "Exalted Orb" },
          { id: "chaos", name: "Chaos Orb" },
          { id: "annul", name: "Orb of Annulment" },
          { id: "alch", name: "Orb of Alchemy" },
        ],
        lines: [
          { id: "divine", primaryValue: 1 },
          { id: "exalted", primaryValue: 0.0025 },
          { id: "chaos", primaryValue: 1 / 13 },
          { id: "annul", primaryValue: 0.2 },
          { id: "alch", primaryValue: 0.005 },
        ],
      },
    ],
    [{ core: { primary: "divine" }, lines: [{ name: "Andvarius", primaryValue: 0.05, listingCount: 2000 }, { name: "Corrupted", primaryValue: 9, listingCount: 50, corrupted: true }] }],
    "",
  );
  expect(set.items.map(({ value, ...p }) => p)).toEqual([
    { en: "Divine Orb", label: "400E" },
    { en: "Chaos Orb", label: "30.76E" },
    { en: "Orb of Annulment", label: "2.6C" },
    { en: "Orb of Alchemy", label: "2E" },
  ]);
  expect(set.uniques.map(({ value, ...p }) => p)).toEqual([{ en: "Andvarius", label: "20E" }]);
});

test("Tencent's from poecurrency.top: each in its unit, the middle of the offers, misread ones left out", () => {
  const set = fromPoecurrency("poe1", [
    {
      category_label: "通货仓库",
      items: [
        { item_name: "混沌石", engname: "Chaos Orb", currency_unit: "c", latest_buy1: 0, latest_sell1: 0 },
        { item_name: "神圣石", engname: "Divine Orb", currency_unit: "c", latest_buy1: 447, latest_sell1: 445, latest_datetime: "2026-12-03 21:00:00" },
        { item_name: "冲突石", engname: "Orb of Conflict", currency_unit: "d", latest_buy1: 1.2, latest_sell1: 0 },
        { item_name: "剥离石", engname: "Orb of Annulment", currency_unit: "c", latest_buy1: 0, latest_sell1: 0, buy_avg: 20, sell_avg: 18 },
        { item_name: "坏数据", currency_unit: "c", latest_buy1: 9999, error: true, error_info: "价格出现剧烈波动, 可能为OCR识别故障" },
        { item_name: "旧数据", currency_unit: "c", latest_buy1: 3, error: true, error_info: "数据已过时超过24h" },
      ],
    },
  ]);
  expect(set.items.map(({ value, ...p }) => p)).toEqual([
    { local: "神圣石", en: "Divine Orb", label: "446C" },
    { local: "冲突石", en: "Orb of Conflict", label: "1.2D" },
    { local: "剥离石", en: "Orb of Annulment", label: "19C" },
    { local: "旧数据", en: undefined, label: "3C" },
  ]);
  expect(set.at).toBe("2026-12-03T13:00:00.000Z");
});
