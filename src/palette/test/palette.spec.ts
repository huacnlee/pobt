// The command palette's search: run with `bun test src/palette`.
import { expect, test } from "bun:test";
import { queryWords, score, search, type Searchable } from "../core";

const e = (label: string, more: Partial<Searchable> = {}): Searchable => ({ id: label, group: "g", label, ...more });

test("a word at the label's start beats one at a word's start, which beats one inside a word", () => {
  const w = queryWords("life");
  const start = score(e("Life Tap"), w);
  const word = score(e("Maximum Life"), w);
  const inside = score(e("Afterlife"), w);
  expect(start).toBeGreaterThan(word);
  expect(word).toBeGreaterThan(inside);
  expect(inside).toBeGreaterThan(0);
});

test("a word found only in the keywords counts least, and one found nowhere drops the entry", () => {
  const w = queryWords("tap");
  const hidden = score(e("生命分流", { keywords: ["Life Tap"] }), w);
  expect(hidden).toBeGreaterThan(0);
  expect(hidden).toBeLessThan(score(e("Untapped"), w));
  expect(score(e("Life Tap"), queryWords("life mana"))).toBe(0);
});

test("the label equal to the query counts again; of two as good the shorter wins", () => {
  expect(score(e("Items"), queryWords("items"))).toBeGreaterThan(score(e("Items page"), queryWords("items")));
  expect(score(e("Iron Reflexes"), queryWords("iron"))).toBeGreaterThan(score(e("Iron Reflexes of the Bear"), queryWords("iron")));
});

test("Chinese labels have no spaces: a word is found inside them, and their English names too", () => {
  const node = e("坚毅之心", { keywords: ["Unwavering Stance"] });
  expect(score(node, queryWords("毅之"))).toBeGreaterThan(0);
  expect(score(node, queryWords("坚毅"))).toBeGreaterThan(score(node, queryWords("毅之")));
  expect(score(node, queryWords("unwavering stance"))).toBeGreaterThan(0);
  expect(score(node, queryWords("unwavering 坚毅"))).toBeGreaterThan(score(node, queryWords("unwavering")));
});

test("a later match at a word's start is the one counted", () => {
  expect(score(e("Lifelike Maximum Life"), queryWords("life"))).toBe(4 - "lifelike maximum life".length / 200);
  expect(score(e("Prelife Life"), queryWords("life"))).toBe(3 - "prelife life".length / 200);
});

test("search keeps each group's best few, the groups by their best entry", () => {
  const entries = [
    ...Array.from({ length: 10 }, (_, i) => e(`Notable ${i} life`, { id: `n${i}`, group: "Passives" })),
    e("Life", { group: "Calcs" }),
    e("Open build", { group: "Commands" }),
  ];
  const r = search(entries, "life");
  expect(r.map((g) => g.group)).toEqual(["Calcs", "Passives"]);
  expect(r[1]!.entries.length).toBe(6);
  expect(r[1]!.entries[0]!.id).toBe("n0");
});

test("with no query, only the groups given a number show, that many of each in their order", () => {
  const entries = [e("a", { group: "Commands" }), e("b", { group: "Commands" }), e("c", { group: "Passives" }), e("d", { group: "Builds" })];
  const r = search(entries, "  ", { idle: (g) => (g === "Commands" ? 1 : g === "Builds" ? 5 : 0) });
  expect(r).toEqual([
    { group: "Commands", entries: [entries[0]!] },
    { group: "Builds", entries: [entries[3]!] },
  ]);
});
