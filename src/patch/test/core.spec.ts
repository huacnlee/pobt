import { expect, test } from "bun:test";
import { defaultConfig, fromRows, label, MARKS, MOD_GROUPS, type ModConfig, type ModUnit, type MarketRow, PALETTE, searchUnits, stripModPatch, tagOf, uniquesOf, type Unit, withStyle } from "../core";
import { MOD_DEFAULTS } from "../mod-defaults";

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

const row = (name: string, chaos: number, kind: MarketRow["kind"] = "currency", depth = 100, more: Partial<MarketRow> = {}): MarketRow => ({ name, kind, chaos, depth, ...more });
const strip = (list: { en?: string; local?: string; label: string }[]) => list.map(({ en, local, label }) => ({ en, local, label }));

test("uniques: the version listed most, none listed too few times or priced past the cap", () => {
  const list = [row("Headhunter", 30000, "unique", 40), row("Headhunter", 90000, "unique", 3), row("Troll", 1, "unique", 2), row("Mirror Bait", 900000, "unique", 89)];
  expect(strip(uniquesOf(list, POE1, 86000))).toEqual([{ en: "Headhunter", local: undefined, label: "174.41D" }]);
});

test("Path of Exile 1: no chaos orb, a divine in chaos, uniques capped at 500 divines, no Foulborn", () => {
  const set = fromRows("poe1", [
    row("Chaos Orb", 1),
    row("Divine Orb", 172),
    row("Mirror of Kalandra", 172 * 2000),
    row("Orb of Alteration", 0.14),
    row("The Doctor", 172 * 3, "card"),
    row("Vaal Regalia", 50, "base"),
    row("Headhunter", 172 * 600, "unique"),
    row("Tabula Rasa", 3, "unique"),
    row("Foulborn Tabula Rasa", 9, "unique"),
  ]);
  expect(strip(set.items)).toEqual([
    { en: "Divine Orb", local: undefined, label: "172C" },
    { en: "Mirror of Kalandra", local: undefined, label: "2000D" },
    { en: "Orb of Alteration", local: undefined, label: "0.14C" },
    { en: "The Doctor", local: undefined, label: "3D" },
  ]);
  expect(strip(set.uniques)).toEqual([{ en: "Tabula Rasa", local: undefined, label: "3C" }]);
});

test("Path of Exile 2: exalted orbs the base, chaos between them and divines, a divine in exalted orbs", () => {
  const set = fromRows("poe2", [row("Exalted Orb", 1), row("Divine Orb", 400), row("Chaos Orb", 30.77), row("Orb of Annulment", 80), row("Orb of Alchemy", 2)]);
  expect(strip(set.items)).toEqual([
    { en: "Divine Orb", local: undefined, label: "400E" },
    { en: "Chaos Orb", local: undefined, label: "30.77E" },
    { en: "Orb of Annulment", local: undefined, label: "2.59C" },
    { en: "Orb of Alchemy", local: undefined, label: "2E" },
  ]);
});

test("Tencent's: its Chinese names kept to match, what it borrowed marked with ~", () => {
  const set = fromRows("poe1", [
    row("Divine Orb", 446, "currency", 50, { local: "神圣石" }),
    row("Orb of Conflict", 535, "currency", 50, { local: "冲突石" }),
    row("Headhunter", 446 * 200, "unique", 40, { borrowed: true }),
  ]);
  expect(strip(set.items)).toEqual([
    { en: "Divine Orb", local: "神圣石", label: "446C" },
    { en: "Orb of Conflict", local: "冲突石", label: "1.19D" },
  ]);
  expect(strip(set.uniques)).toEqual([{ en: "Headhunter", local: undefined, label: "~200D" }]);
});

// ---- the mod patch's settings

const units: ModUnit[] = [
  { group: "equip", key: "base_maximum_life", text: "+# 最大生命", en: "+# to maximum Life", affix: "P", tiers: 13, shared: false },
  { group: "equip", key: "base_fire_damage_resistance_%", text: "+#% 火焰抗性", en: "+#% to Fire Resistance", affix: "S", tiers: 8, shared: false },
  { group: "altar", key: "map_boss_additional_divine_orb_to_drop", text: "最终首领掉落 # 个额外的神圣石", en: "Final Boss drops # additional Divine Orb", affix: null, tiers: 0, shared: false },
];

test("the defaults: each game's own, prefixes, suffixes and tiers shown", () => {
  const defaults = [
    { group: "equip" as const, key: "base_maximum_life", color: "#4ade80" },
    { group: "map" as const, key: "map_player_no_regeneration", color: "#ff2020", mark: "▲", games: ["poe1" as const] },
  ];
  expect(defaultConfig("poe1", defaults)).toEqual({
    affix: true,
    tier: true,
    mods: { "equip/base_maximum_life": { color: "#4ade80" }, "map/map_player_no_regeneration": { color: "#ff2020", mark: "▲" } },
  });
  expect(Object.keys(defaultConfig("poe2", defaults).mods)).toEqual(["equip/base_maximum_life"]);
});

test("the shipped defaults are the mods' of their groups, in the palette's colours, marks offered", () => {
  const colors = new Set(PALETTE.map((p) => p.color));
  for (const d of MOD_DEFAULTS) {
    expect(MOD_GROUPS).toContain(d.group);
    expect(colors.has(d.color)).toBe(true);
    if (d.mark) expect(MARKS).toContain(d.mark);
  }
  // Equipment's mods get no colour; the altars' Divine Orbs (the user's example) the brightest green with a star.
  expect(MOD_DEFAULTS.some((d) => d.group === "equip")).toBe(false);
  expect(defaultConfig("poe1", MOD_DEFAULTS).mods["altar/chance_%_to_drop_additional_divine_orb"]).toEqual({ color: "#00ff00", mark: "★" });
});

test("a style is set, changed and cleared; a colour not #rrggbb is none", () => {
  let c: ModConfig = { affix: true, tier: true, mods: {} };
  c = withStyle(c, "equip/base_maximum_life", { color: "#4ADE80" });
  c = withStyle(c, "equip/base_maximum_life", { ...c.mods["equip/base_maximum_life"], mark: "★" });
  expect(c.mods["equip/base_maximum_life"]).toEqual({ color: "#4ade80", mark: "★" });
  expect(withStyle(c, "equip/base_maximum_life", { color: "green" }).mods).toEqual({});
  expect(withStyle(c, "equip/base_maximum_life", null).mods).toEqual({});
});

test("search: a group's mods by their text, English or stats, every word, the styled first", () => {
  const c: ModConfig = { affix: true, tier: true, mods: { "equip/base_fire_damage_resistance_%": { color: "#4ade80" } } };
  expect(searchUnits(units, "equip", "", c).map((u) => u.key)).toEqual(["base_fire_damage_resistance_%", "base_maximum_life"]);
  expect(searchUnits(units, "equip", "生命", c).map((u) => u.key)).toEqual(["base_maximum_life"]);
  expect(searchUnits(units, "equip", "maximum life", c).map((u) => u.key)).toEqual(["base_maximum_life"]);
  expect(searchUnits(units, "altar", "divine", c).map((u) => u.key)).toEqual(["map_boss_additional_divine_orb_to_drop"]);
});

test("the tag before a value, and a copied line without what the patch added", () => {
  expect(tagOf("P", 1, { affix: true, tier: true })).toBe("[P T1] ");
  expect(tagOf("S", 3, { affix: true, tier: false })).toBe("[S] ");
  expect(tagOf("S", 3, { affix: false, tier: true })).toBe("[T3] ");
  expect(tagOf("S", 3, { affix: false, tier: false })).toBe("");
  expect(stripModPatch("★ [P T1] +120 to maximum Life")).toBe("+120 to maximum Life");
  expect(stripModPatch("[S] +30% to Fire Resistance")).toBe("+30% to Fire Resistance");
  expect(stripModPatch("[Thread] rewards")).toBe("[Thread] rewards");
});
