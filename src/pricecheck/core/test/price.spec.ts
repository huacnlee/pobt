import { expect, test } from "bun:test";
import { parseItem } from "../item";
import { defaultFilters, groupListings, isBulk, ratesOf, searchOf, staticIdOf } from "../price";
import type { ModFilter } from "../stats";

const life: ModFilter = { id: "explicit.stat_3299347043", text: "+78 to maximum Life", type: "explicit", value: 78, min: 78, max: null, on: false };
const fire: ModFilter = { id: "explicit.stat_3372524247", text: "+40% to Fire Resistance", type: "explicit", value: 40, min: 40, max: null, on: false };

test("a unique by its name and base, corrupted as it is, its mods not asked", () => {
  const item = parseItem("Item Class: Belts\nRarity: Unique\nHeadhunter\nLeather Belt\n--------\nItem Level: 84\n--------\n+40 to maximum Life")!;
  const f = defaultFilters(item, [life]);
  expect(f.mods[0].on).toBe(false);
  expect(searchOf(item, f)).toEqual({
    query: {
      status: { option: "online" },
      name: "Headhunter",
      type: "Leather Belt",
      filters: { misc_filters: { filters: { corrupted: { option: "false" } } } },
      stats: [{ type: "and", filters: [] }],
    },
    sort: { price: "asc" },
  });
});

test("a rare by its base and its mods at nine tenths of their rolls, any rarity but unique", () => {
  const item = parseItem("Item Class: Rings\nRarity: Rare\nDoom Loop\nRuby Ring\n--------\nItem Level: 81\n--------\n+78 to maximum Life\n+40% to Fire Resistance")!;
  const f = defaultFilters(item, [life, fire]);
  const q = searchOf(item, f).query;
  expect(q.type).toBe("Ruby Ring");
  expect(q.name).toBeUndefined();
  expect(q.filters).toEqual({ type_filters: { filters: { rarity: { option: "nonunique" } } } });
  expect(q.stats).toEqual([
    {
      type: "and",
      filters: [
        { id: life.id, value: { min: 70.2 }, disabled: false },
        { id: fire.id, value: { min: 36 }, disabled: false },
      ],
    },
  ]);
  // the player's changes: one mod off, item level and offline sellers asked
  const changed = { ...f, online: false, itemLevel: { ...f.itemLevel, on: true }, mods: f.mods.map((m) => (m.id === fire.id ? { ...m, on: false } : m)) };
  const q2 = searchOf(item, changed).query;
  expect(q2.status).toEqual({ option: "any" });
  expect((q2.filters as Record<string, { filters: Record<string, unknown> }>).misc_filters.filters.ilvl).toEqual({ min: 81 });
  expect((q2.stats as { filters: unknown[] }[])[0].filters).toHaveLength(1);
});

test("a gem by its level and quality; Tencent's words as they are", () => {
  const gem = parseItem("Item Class: Skill Gems\nRarity: Gem\nVaal Grace\n--------\nLevel: 21 (Max)\nQuality: +20% (augmented)\n--------\nCorrupted")!;
  const q = searchOf(gem, defaultFilters(gem, [])).query;
  expect(q.type).toBe("Vaal Grace");
  expect(q.filters).toEqual({ misc_filters: { filters: { quality: { min: 20 }, gem_level: { min: 21 }, corrupted: { option: "true" } } } });
  const zh = parseItem("物品类别：腰带\n稀有度：传奇\n猎首\n皮革腰带")!;
  expect(searchOf(zh, defaultFilters(zh, [])).query).toMatchObject({ name: "猎首", type: "皮革腰带" });
});

test("five links asked as they are; an unidentified unique by its rarity and base", () => {
  const armour = parseItem("Item Class: Body Armours\nRarity: Unique\nTabula Rasa\nSimple Robe\n--------\nSockets: W-W-W-W-W-W\n--------\nItem Level: 70")!;
  expect(armour.links).toBe(6);
  expect(searchOf(armour, defaultFilters(armour, [])).query.filters).toMatchObject({ socket_filters: { filters: { links: { min: 6 } } } });
  const unid = parseItem("Item Class: Belts\nRarity: Unique\nLeather Belt\n--------\nItem Level: 84\n--------\nUnidentified")!;
  const q = searchOf(unid, defaultFilters(unid, [])).query;
  expect(q.name).toBeUndefined();
  expect(q.type).toBe("Leather Belt");
  expect(q.filters).toMatchObject({ type_filters: { filters: { rarity: { option: "unique" } } } });
});

test("a currency or a card is priced by the bulk exchange, by its id in the site's words", () => {
  expect(isBulk(parseItem("Item Class: Stackable Currency\nRarity: Currency\nDivine Orb\n--------\nStack Size: 3/20")!)).toBe(true);
  expect(isBulk(parseItem("Item Class: Rings\nRarity: Rare\nDoom Loop\nRuby Ring")!)).toBe(false);
  const statics = [
    { id: "divine", text: "神圣石" },
    { id: "chaos", text: "混沌石" },
  ];
  expect(staticIdOf("神圣石", statics)).toBe("divine");
  expect(staticIdOf("Nothing", statics)).toBeNull();
});

test("listings by price, one seller's same price once; the exchange's rates, cheapest first", () => {
  const at = (amount: number, currency: string, seller: string) => ({ amount, currency, seller, indexed: "" });
  expect(groupListings([at(5, "chaos", "a"), at(5, "chaos", "a"), at(5, "chaos", "b"), at(1, "divine", "c")])).toEqual([
    { amount: 5, currency: "chaos", count: 2 },
    { amount: 1, currency: "divine", count: 1 },
  ]);
  const offer = (have: string, pay: number, get: number, stock: number) => ({ have, pay, get, stock, seller: "" });
  expect(ratesOf([offer("chaos", 360, 2, 10), offer("chaos", 170, 1, 3), offer("divine", 1, 1, 1)])).toEqual([
    { have: "chaos", each: 170, stock: 3 },
    { have: "chaos", each: 180, stock: 10 },
    { have: "divine", each: 1, stock: 1 },
  ]);
});
