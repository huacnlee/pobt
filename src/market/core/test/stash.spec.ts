import { describe, expect, test } from "bun:test";
import { readFileSync } from "fs";
import { bookOf, find, itemKey, matches, type Priced, slotsOf, type StashFile, type StashSlot } from "../stash";

const file = (game: string) => JSON.parse(readFileSync(new URL(`../../data/stash-${game}.json`, import.meta.url), "utf8")) as StashFile;
const row = (name: string, chaos: number, local?: string) => ({ name, chaos, local }) as Priced;

describe("the tabs' layouts, from the game's tables", () => {
  for (const [game, ids] of [
    ["poe1", ["currency", "fragment", "essence", "delirium", "blight", "delve", "catalyst"]],
    ["poe2", ["currency", "essence", "socketable", "ritual", "breach", "delirium", "abyss", "expedition", "fragment"]],
  ] as const) {
    test(`${game} has its tabs, every slot inside its tab and none on another`, () => {
      const { tabs } = file(game);
      expect(tabs.map((t) => t.id)).toEqual([...ids]);
      for (const tab of tabs) {
        (tab.pages ?? [""]).forEach((_, page) => {
          const { drawn } = slotsOf(tab, page);
          expect(drawn.some((s) => s.n)).toBe(true);
          const right = (s: StashSlot) => s.x + s.s * s.w;
          const bottom = (s: StashSlot) => s.y + s.s * s.h;
          drawn.forEach((a, i) => {
            expect(right(a)).toBeLessThanOrEqual(tab.width);
            expect(bottom(a)).toBeLessThanOrEqual(tab.height);
            for (const b of drawn.slice(i + 1)) {
              const apart = a.x >= right(b) - 2 || b.x >= right(a) - 2 || a.y >= bottom(b) - 2 || b.y >= bottom(a) - 2;
              if (!apart) throw new Error(`${tab.id}: ${a.n} stands on ${b.n}`);
            }
          });
        });
      }
    });
  }

  test("every item has its names in the languages of the realms", () => {
    for (const game of ["poe1", "poe2"]) {
      const { names, tabs } = file(game);
      for (const s of tabs.flatMap((t) => t.slots)) if (s.n) expect([s.n, names[s.n]?.["zh-rTW"], names[s.n]?.["ko-KR"]].every(Boolean)).toBe(true);
    }
    expect(file("poe1").names["Divine Orb"]?.["zh-rCN"]).toBe("神圣石");
  });

  test("a slot the game shows only while it holds something is listed apart", () => {
    const ritual = file("poe2").tabs.find((t) => t.id === "ritual")!;
    const { drawn, apart } = slotsOf(ritual, 0);
    expect(apart.map((s) => s.n)).toContain("Omen of Corruption");
    expect(drawn.map((s) => s.n)).not.toContain("Omen of Corruption");
  });

  test("a page has its own slots and the tab's common ones", () => {
    const currency = file("poe1").tabs[0]!;
    const general = slotsOf(currency, 0).drawn;
    expect(general.some((s) => s.n === "Chaos Orb")).toBe(true);
    expect(slotsOf(currency, 1).drawn.some((s) => s.n === "Chaos Orb")).toBe(false);
    for (const page of [0, 1, 2]) expect(slotsOf(currency, page).drawn.filter((s) => !s.n).length).toBeGreaterThan(0);
  });
});

test("an item is found by its English name, however spelt, or the market's own", () => {
  const book = bookOf([row("Hinekoras Lock", 9), row("神圣石", 300), row("Orb of Alchemy", 2, "点金石")], "Chaos Orb");
  expect(find(book, ["Hinekora's Lock"])?.chaos).toBe(9);
  expect(find(book, ["Divine Orb", "神圣石"])?.chaos).toBe(300);
  expect(find(book, [undefined, "点金石"])?.name).toBe("Orb of Alchemy");
  // the unit prices are in is worth one, though the market lists no price of it
  expect(find(book, ["Chaos Orb"])?.chaos).toBe(1);
  expect(find(book, ["Mirror of Kalandra", "卡兰德的魔镜"])).toBeUndefined();
  expect(itemKey(" 混沌石 ")).toBe("混沌石");
});

test("a search takes every word, in either name", () => {
  expect(matches("omen light", ["Omen of Light", "光之预兆"])).toBe(true);
  expect(matches("预兆", ["Omen of Light", "光之预兆"])).toBe(true);
  expect(matches("omen dark", ["Omen of Light"])).toBe(false);
});
