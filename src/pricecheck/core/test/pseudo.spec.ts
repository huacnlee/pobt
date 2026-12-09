import { expect, test } from "bun:test";
import { parseItem } from "../item";
import { startMods } from "../price";
import { totalsOf } from "../pseudo";
import type { ModFilter } from "../stats";

const mod = (stat: string, value: number, type = "explicit", tier?: number): ModFilter => ({
  id: `${type}.${stat}`,
  text: stat.replace("#", String(value)),
  type,
  stat,
  value,
  min: value,
  max: null,
  on: false,
  tier,
});

const ring = parseItem(["Item Class: Rings", "Rarity: Rare", "Doom Loop", "Ruby Ring"].join("\n"))!;

test("the pseudo totals: life with half the strength, resistances per element, chaos in all resistances", () => {
  const mods = [mod("+# to maximum Life", 50), mod("+# to Strength", 30), mod("+#% to Fire and Cold Resistances", 12), mod("+#% to Lightning Resistance", 30), mod("+#% to Chaos Resistance", 20)];
  const totals = Object.fromEntries(totalsOf(mods, false).map((t) => [t.key, t.value]));
  expect(totals).toMatchObject({ life: 65, elementalResistance: 54, resistance: 74, chaosResistance: 20, strength: 30 });
  // mana only with a mana mod
  expect(totals.mana).toBeUndefined();
  // a unique's only of two explicit mods
  expect(totalsOf([mod("+# to maximum Life", 50)], true)).toEqual([]);
});

test("ticked as the item opens: a rare's high tiers and the totals they make, in place of their mods", () => {
  const int = mod("+# to Intelligence", 53, "explicit", 1);
  const gems = mod("+# to Level of all Skill Gems", 1, "explicit", 1);
  const res = mod("+#% to Cold Resistance", 33, "explicit", 4);
  const mods = [mod("+# to maximum Mana", 20, "implicit"), int, gems, res];
  const totals = totalsOf(mods, false).map((t) => ({ id: `pseudo.${t.key}`, key: t.key, stat: t.pseudo, value: t.value, from: t.from }));
  const start = startMods(ring, mods, totals);
  const on = (id: string) => start.find((m) => m.id === id)?.on;
  expect(on("pseudo.intelligence")).toBe(true);
  expect(on("pseudo.elementalResistance")).toBe(false);
  expect(on(int.id)).toBe(false);
  expect(on(gems.id)).toBe(true);
  expect(on(res.id)).toBe(false);
  expect(on("implicit.+# to maximum Mana")).toBe(false);
  // none ticked when the player asks so
  expect(startMods(ring, mods, totals, { tick: "none" }).some((m) => m.on)).toBe(false);
});

test("a plain copy (no tiers): life and elemental resistance totals in place of their mods, the others ticked", () => {
  const mods = [mod("+# to maximum Life", 70), mod("+#% to Fire Resistance", 40), mod("#% increased Movement Speed", 25)];
  const totals = totalsOf(mods, false).map((t) => ({ id: `pseudo.${t.key}`, key: t.key, stat: t.pseudo, value: t.value, from: t.from }));
  const start = startMods(ring, mods, totals);
  expect(start.filter((m) => m.on).map((m) => m.id)).toEqual(["pseudo.life", "pseudo.elementalResistance", "explicit.#% increased Movement Speed"]);
});
