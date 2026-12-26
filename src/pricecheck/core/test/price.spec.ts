import { expect, test } from "bun:test";
import { parseItem, weaponDps } from "../item";
import { defaultFilters, hasBulkExchange, isBulk, openAffixes, searchOf, startMods, staticIdOf } from "../price";
import type { ModFilter } from "../stats";

const life: ModFilter = { id: "explicit.stat_3299347043", text: "+78 to maximum Life", type: "explicit", stat: "+# to maximum Life", value: 78, min: 78, max: null, on: false };
const fire: ModFilter = { id: "explicit.stat_3372524247", text: "+40% to Fire Resistance", type: "explicit", stat: "+#% to Fire Resistance", value: 40, min: 40, max: null, on: false };
/** An item copied, its lines given apart. */
const copied = (...lines: string[]) => parseItem(lines.join("\n"))!;

test("a unique by its name and base, corrupted as it is, its explicit mods ticked at their rolls", () => {
  const item = copied("Item Class: Belts", "Rarity: Unique", "Headhunter", "Leather Belt", "--------", "Item Level: 84", "--------", "+40 to maximum Life");
  const f = defaultFilters(item, startMods(item, [life], [], { spread: 0 }));
  expect(f.mods[0]).toMatchObject({ on: true, min: 78 });
  expect(searchOf(item, { ...f, mods: [] })).toEqual({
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

test("a rare by its type, never its name or its base, any rarity but unique, not corrupted; its mods at nine tenths of their rolls", () => {
  const item = copied("Item Class: Rings", "Rarity: Rare", "Doom Loop", "Ruby Ring", "--------", "Item Level: 81", "--------", "+78 to maximum Life", "+40% to Fire Resistance");
  const f = defaultFilters(item, startMods(item, [life, fire], []));
  const q = searchOf(item, f).query;
  expect(q.type).toBeUndefined();
  expect(q.name).toBeUndefined();
  expect(q.filters).toEqual({
    type_filters: { filters: { category: { option: "accessory.ring" }, rarity: { option: "nonunique" } } },
    misc_filters: { filters: { corrupted: { option: "false" } } },
  });
  expect(searchOf(item, { ...f, byCategory: false }).query.type).toBe("Ruby Ring");
  expect(q.stats).toEqual([
    {
      type: "and",
      filters: [
        { id: life.id, value: { min: 70.2 }, disabled: false },
        { id: fire.id, value: { min: 36 }, disabled: false },
      ],
    },
  ]);
  // the player's changes: one mod off, item level, any listing, by its category, not mirrored, fractured
  const changed = {
    ...f,
    status: "any" as const,
    byCategory: true,
    mirrored: "no" as const,
    fractured: "yes" as const,
    itemLevel: { ...f.itemLevel, on: true },
    mods: f.mods.map((m) => (m.id === fire.id ? { ...m, on: false } : m)),
  };
  const q2 = searchOf(item, changed).query;
  expect(q2.status).toEqual({ option: "any" });
  expect(q2.type).toBeUndefined();
  expect(q2.filters).toEqual({
    type_filters: { filters: { category: { option: "accessory.ring" }, rarity: { option: "nonunique" } } },
    misc_filters: { filters: { ilvl: { min: 81 }, corrupted: { option: "false" }, mirrored: { option: "false" }, fractured_item: { option: "true" } } },
  });
  expect((q2.stats as { filters: unknown[] }[])[0].filters).toHaveLength(1);
});

test("an item's defences, a weapon's damage per second, its influences, split and synthesised", () => {
  const item = copied(
    "Item Class: Body Armours",
    "Rarity: Rare",
    "Grim Shell",
    "Astral Plate",
    "--------",
    "Armour: 1897 (augmented)",
    "--------",
    "Item Level: 85",
    "--------",
    "Shaper Item",
    "Split",
    "Synthesised Item",
  );
  expect(item).toMatchObject({ defences: { ar: 1897 }, influences: ["shaper"], split: true, synthesised: true, category: "armour.chest" });
  const f = defaultFilters(item, []);
  expect(f.ar).toEqual({ on: false, min: 1707.3, max: null });
  const q = searchOf(item, { ...f, ar: { ...f.ar, on: true }, split: "yes", synthesised: "yes" }).query;
  expect(q.filters).toMatchObject({
    armour_filters: { filters: { ar: { min: 1707.3 } } },
    misc_filters: { filters: { split: { option: "true" }, synthesised_item: { option: "true" }, shaper_item: { option: "true" } } },
  });
  const claw = copied("物品类别: 爪", "稀 有 度: 传奇", "贪婪之暗 ‹~6D›", "刺眼钩", "--------", "爪", "品质: +20% (augmented)", "物理伤害: 185-329 (augmented)", "攻击暴击率: 7.50%", "每秒攻击次数: 1.50", "--------", "物品等级: 85");
  expect(claw.name).toBe("贪婪之暗");
  expect(claw.weapon).toEqual({ dps: 385.5, pdps: 385.5, edps: 0, aps: 1.5, crit: 7.5 });
  expect(claw.category).toBe("weapon.claw");
  const wf = defaultFilters(claw, [], { spread: 0 });
  expect(searchOf(claw, { ...wf, dps: { ...wf.dps, on: true } }).query.filters).toMatchObject({ weapon_filters: { filters: { dps: { min: 385.5 } } } });
  // a weapon under 20% quality: its physical damage as at 20%
  expect(weaponDps({ physical: 100, elemental: 0, chaos: 0, aps: 1 }, 0, 100).pdps).toBe(110);
});

test("Path of Exile 2's weapons: their damage per second searched among its site's equipment filters", () => {
  // the client words its crit "Critical Hit Chance" (暴击率), and may give each element's damage a line
  const bow = copied("Item Class: Bows", "Rarity: Rare", "Storm Thirst", "Gemini Bow", "--------", "Quality: +20% (augmented)", "Physical Damage: 50-100 (augmented)", "Fire Damage: 10-20 (augmented)", "Lightning Damage: 5-55 (augmented)", "Critical Hit Chance: 5.00%", "Attacks per Second: 1.10", "--------", "Item Level: 80");
  expect(bow.weapon).toEqual({ dps: 132, pdps: 82.5, edps: 49.5, aps: 1.1, crit: 5 });
  const cn = copied("物品类别: 弓", "稀 有 度: 稀有", "风暴之渴", "双子弓", "--------", "物理伤害: 50-100 (augmented)", "元素伤害: 10-20 (augmented), 5-55 (augmented)", "暴击率: 5.00%", "每秒攻击次数: 1.10", "--------", "物品等级: 80");
  expect(cn.weapon).toMatchObject({ edps: 49.5, crit: 5 });
  const f = defaultFilters(bow, [], { spread: 0 });
  // a weapon not unique: by its damage per second at first
  expect(f.dps).toEqual({ on: true, min: 132, max: null });
  const q = searchOf(bow, { ...f, dps: { ...f.dps, on: true }, pdps: { ...f.pdps, on: true }, crit: { ...f.crit, on: true }, itemLevel: { ...f.itemLevel, on: true }, split: "yes" }, "poe2").query;
  expect(q.filters).toEqual({
    type_filters: { filters: { category: { option: "weapon.bow" }, rarity: { option: "nonunique" }, ilvl: { min: 80 } } },
    misc_filters: { filters: { corrupted: { option: "false" } } },
    equipment_filters: { filters: { dps: { min: 132 }, pdps: { min: 82.5 }, crit: { min: 5 } } },
  });
});

test("the listings' status as chosen", () => {
  const item = copied("Item Class: Belts", "Rarity: Unique", "Headhunter", "Leather Belt");
  expect(searchOf(item, defaultFilters(item, [], { status: "securable" })).query.status).toEqual({ option: "securable" });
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

test("prices asked in a currency chosen; Tencent's site has no bulk exchange", () => {
  const item = parseItem(["Item Class: Belts", "Rarity: Unique", "Headhunter", "Leather Belt"].join("\n"))!;
  const q = searchOf(item, defaultFilters(item, [], { currency: "divine" })).query;
  expect(q.filters).toMatchObject({ trade_filters: { filters: { price: { option: "divine" } } } });
  expect(searchOf(item, defaultFilters(item, [])).query.filters).not.toHaveProperty("trade_filters");
  expect(hasBulkExchange("https://poe.game.qq.com/")).toBe(false);
  expect(hasBulkExchange("https://www.pathofexile.com/")).toBe(true);
});

test("a normal piece of equipment is a base to craft on: its base, rarity and item level, no more than mods need", () => {
  const item = copied("Item Class: Bows", "Rarity: Normal", "Superior Gemini Bow", "--------", "Quality: +28% (augmented)", "--------", "Item Level: 84");
  const q = searchOf(item, defaultFilters(item, [], { game: "poe2" }), "poe2").query;
  expect(q.type).toBe("Gemini Bow");
  expect(q.filters).toEqual({
    type_filters: { filters: { rarity: { option: "normal" }, ilvl: { min: 82 }, quality: { min: 28 } } },
    misc_filters: { filters: { corrupted: { option: "false" } } },
  });
});

test("a unique's mods by what they roll between: a perfect roll as it is; of more than three, those rolled well", () => {
  const item = copied("Item Class: Belts", "Rarity: Unique", "Headhunter", "Leather Belt", "--------", "Mirrored");
  const mod = (id: string, value: number, min: number, max: number): ModFilter => ({ ...life, id, value, min: value, roll: { min, max } });
  const mods = [mod("a", 60, 50, 60), mod("b", 58, 40, 60), mod("c", 41, 40, 60)];
  expect(startMods(item, mods, []).map((m) => [m.on, m.min])).toEqual([
    [true, 60],
    [true, 56],
    [true, 40],
  ]);
  expect(startMods(item, [...mods, mod("d", 59, 40, 60)], []).map((m) => m.on)).toEqual([true, true, false, true]);
  expect(defaultFilters(item, []).mirrored).toBe("yes");
});

test("the free prefixes and suffixes of an item that can still be crafted on", () => {
  const lines = ["Item Class: Rings", "Rarity: Rare", "Doom Loop", "Ruby Ring", "--------", "Item Level: 81", "--------", '{ Prefix Modifier "Prime" (Tier: 1) — Life }', "+78(70-79) to maximum Life", '{ Master Crafted Suffix Modifier "of Craft" — Fire }', "+40(36-40)% to Fire Resistance (crafted)"];
  expect(openAffixes(copied(...lines))).toEqual({ prefix: 2, suffix: 2 });
  expect(openAffixes(copied(...lines, "--------", "Corrupted"))).toBeNull();
  // a plain copy does not say which its mods are
  expect(openAffixes(copied(...lines.filter((l) => !l.startsWith("{"))))).toBeNull();
});
