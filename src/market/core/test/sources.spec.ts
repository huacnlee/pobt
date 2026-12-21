import { expect, test } from "bun:test";
import { borrow, poe2Divine, poe2Prices, tencentPrices } from "../sources";
import type { Price } from "../types";
import { worth } from "../value";

test("an exalted market supplies the divine rate for stash pages without rates", () => {
  const page = { core: { primary: "exalted", rates: { exalted: 1 } }, lines: [{ id: "divine", primaryValue: 320 }] };
  const stash = [{ type: "UniqueJewels", page: { lines: [{ name: "Jewel", primaryValue: 0.5 }] } }];
  expect(poe2Divine([page])).toBe(320);
  expect(poe2Prices([{ type: "Currency", page }], stash).map((p) => p.chaos)).toEqual([320, 160]);
  expect(poe2Prices([], stash)).toEqual([]);
});

test("POE2 Tencent prices with Chinese names and a divine quoted in chaos", () => {
  const { prices } = tencentPrices("poe2", [{ items: [
    { item_name: "崇高石", currency_unit: "e", latest_buy1: 0 },
    { item_name: "混沌石", currency_unit: "e", latest_buy1: 20 },
    { item_name: "神圣石", currency_unit: "c", latest_buy1: 15 },
    { item_name: "测试", currency_unit: "d", latest_buy1: 2 },
  ] }]);
  expect(prices.map((p) => [p.name, p.chaos])).toEqual([["Exalted Orb", 1], ["Chaos Orb", 20], ["Divine Orb", 300], ["测试", 600]]);
  expect(worth(prices[0], 10)).toBe(10);
  expect(worth(prices[1])).toBeLessThan(20);
});

test("Path of Exile 2 on poe.ninja: prices in exalted orbs, from each page's primary currency", () => {
  const exchange = [
    {
      type: "Currency",
      page: {
        core: { primary: "divine", rates: { exalted: 400, chaos: 13 } },
        items: [
          { id: "divine", name: "Divine Orb" },
          { id: "annul", name: "Orb of Annulment" },
        ],
        lines: [
          { id: "divine", primaryValue: 1, volumePrimaryValue: 200 },
          { id: "annul", primaryValue: 0.2, volumePrimaryValue: 10 },
        ],
      },
    },
  ];
  const stash = [{ type: "UniqueAccessories", page: { core: { primary: "divine" }, lines: [{ id: 7, name: "Andvarius", baseType: "Gold Ring", primaryValue: 0.05, listingCount: 2000 }, { name: "Gone", primaryValue: 9, corrupted: true }] } }];
  expect(poe2Divine(exchange.map((e) => e.page))).toBe(400);
  const prices = poe2Prices(exchange, stash);
  expect(prices.map((p) => [p.id, p.name, p.kind, p.chaos, p.listings])).toEqual([
    ["Currency:divine", "Divine Orb", "currency", 400, 200],
    ["Currency:annul", "Orb of Annulment", "currency", 80, 50],
    ["UniqueAccessories:7", "Andvarius", "unique", 20, 2000],
  ]);
});

test("Tencent's on poecurrency.top: each in its unit, named in English with the Chinese beside it, misread left out", () => {
  const { prices, at } = tencentPrices("poe1", [
    {
      category_label: "通货仓库",
      items: [
        { item_name: "混沌石", engname: "Chaos Orb", currency_unit: "c", latest_buy1: 0, latest_sell1: 0 },
        { item_name: "神圣石", engname: "Divine Orb", currency_unit: "c", latest_buy1: 447, latest_sell1: 445, latest_datetime: "2026-12-03 21:00:00" },
        { item_name: "冲突石", engname: "Orb of Conflict", currency_unit: "d", latest_buy1: 1.2, latest_sell1: 0, buy_avg_ratio: -8.88 },
        { item_name: "坏数据", currency_unit: "c", latest_buy1: 9999, error: true, error_info: "价格出现剧烈波动, 可能为OCR识别故障" },
      ],
    },
    { category_label: "命运卡", items: [{ item_name: "疯医", engname: "The Doctor", currency_unit: "d", latest_buy1: 3 }] },
  ]);
  expect(prices.map((p) => [p.name, p.local, p.kind, Math.round(p.chaos * 100) / 100])).toEqual([
    ["Chaos Orb", "混沌石", "currency", 1],
    ["Divine Orb", "神圣石", "currency", 446],
    ["Orb of Conflict", "冲突石", "currency", 535.2],
    ["The Doctor", "疯医", "card", 1338],
  ]);
  expect(prices[2].spark).toEqual([0, -8.88]);
  expect(at).toBe("2026-12-03T13:00:00.000Z");
});

test("what Tencent's market lacks is borrowed from the official realm's, by the divine", () => {
  const p = (name: string, chaos: number): Price => ({ id: `x:${name}`, name, baseType: name, kind: "currency", chaos, listings: 10 });
  const own = [p("Divine Orb", 446), p("Orb of Conflict", 535)];
  const other = [p("Divine Orb", 172), p("Orb of Conflict", 100), { ...p("Headhunter", 172 * 200), kind: "unique" as const }];
  const all = borrow(own, 446, other, 172);
  expect(all.map((x) => [x.name, x.chaos, !!x.borrowed])).toEqual([
    ["Divine Orb", 446, false],
    ["Orb of Conflict", 535, false],
    ["Headhunter", 446 * 200, true],
  ]);
});

test("Path of Exile 2's pictures: poe.ninja's own copies on the exchange, the game's CDN on the uniques' pages", () => {
  const exchange = [
    {
      type: "Runes",
      page: {
        core: { primary: "exalted", rates: { exalted: 1 } },
        items: [{ id: "adept-rune", name: "Adept Rune", image: "https://assets.poe.ninja/poe2/items/soulcore/dexrune.webp" }],
        lines: [{ id: "adept-rune", primaryValue: 2 }],
      },
    },
  ];
  const stash = [
    { type: "UniqueArmours", page: { core: { primary: "exalted" }, lines: [{ name: "Northpaw", icon: "https://web.poecdn.com/gen/image/x/Northpaw.png", primaryValue: 3 }] } },
  ];
  const icons = poe2Prices(exchange, stash).map((p) => p.icon);
  expect(icons).toEqual(["https://assets.poe.ninja/poe2/items/soulcore/dexrune.webp", "gen/image/x/Northpaw.png"]);
});

test("Tencent's own prices take the official realm's pictures of the same items", () => {
  const p = (name: string, icon?: string): Price => ({ id: `x:${name}`, name, baseType: name, kind: "currency", chaos: 1, listings: 10, icon });
  const own = [p("Divine Orb"), p("Hinekoras Lock"), p("Mirror of Kalandra", "own.png"), p("测试")];
  const other = [p("Divine Orb", "divine.png"), p("Hinekora's Lock", "lock.png"), p("Mirror of Kalandra", "mirror.png")];
  expect(borrow(own, 1, other, 1).slice(0, 4).map((x) => x.icon)).toEqual(["divine.png", "lock.png", "own.png", undefined]);
});
