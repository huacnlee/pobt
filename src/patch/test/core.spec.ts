import { expect, test } from "bun:test";
import { fromRows, label, type MarketRow, uniquesOf, type Unit } from "../core";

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
