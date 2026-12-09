import { expect, test } from "bun:test";
import { parseItem } from "../item";
import { type SiteStat, shapeOf, StatIndex } from "../stats";

// as Path of Building's TradeSiteStats.lua and Tencent's stats.csv word them
const STATS: SiteStat[] = [
  { id: "explicit.stat_3299347043", text: "+# to maximum Life", type: "explicit", zh: ["+# 最大生命"] },
  { id: "implicit.stat_3299347043", text: "+# to maximum Life", type: "implicit", zh: ["+# 最大生命"] },
  { id: "explicit.stat_1940865751", text: "Adds # to # Physical Damage (Local)", type: "explicit" },
  { id: "explicit.stat_1940865752", text: "Adds # to # Physical Damage", type: "explicit" },
  { id: "explicit.stat_2974417149", text: "#% increased Spell Damage", type: "explicit", zh: ["法术伤害提高 #%"] },
  { id: "crafted.stat_3372524247", text: "+#% to Fire Resistance", type: "crafted", zh: ["+#% 火焰抗性"] },
  { id: "explicit.stat_2250533757", text: "#% increased Movement Speed", type: "explicit", zh: ["#% 移动速度提高", "移动速度加快 #%"] },
  { id: "pseudo.pseudo_total_life", text: "+# total maximum Life", type: "pseudo" },
];

test("a stat's shape: its numbers as #, no sign before one", () => {
  expect(shapeOf("+78 to maximum Life")).toBe("# to maximum Life");
  expect(shapeOf("+# to maximum Life")).toBe("# to maximum Life");
  expect(shapeOf("Adds 10 to 20.5 Physical Damage")).toBe("Adds # to # Physical Damage");
});

test("an English item's mods: their kind by their mark, a range's average, reduced as increased negated", () => {
  const index = new StatIndex(STATS, "en");
  expect(index.match("+78 to maximum Life")).toMatchObject({ id: "explicit.stat_3299347043", value: 78, min: 78 });
  expect(index.match("+40 to maximum Life (implicit)")).toMatchObject({ id: "implicit.stat_3299347043", value: 40 });
  expect(index.match("Adds 10 to 20 Physical Damage")).toMatchObject({ id: "explicit.stat_1940865752", value: 15 });
  expect(index.match("+30% to Fire Resistance (crafted)")).toMatchObject({ id: "crafted.stat_3372524247", value: 30 });
  expect(index.match("12% reduced Spell Damage")).toMatchObject({ id: "explicit.stat_2974417149", value: -12, min: null, max: -12 });
  expect(index.match("Item Level: 84")).toBeNull();
});

test("a Tencent item's mods in Tencent's words, each stat once", () => {
  const item = parseItem("物品类别: 戒指\n稀 有 度: 稀有\n末日之环\n红玉戒指\n--------\n物品等级: 81\n--------\n+78 最大生命\n法术伤害提高 20%\n法术伤害降低 5%")!;
  const mods = new StatIndex(STATS, "zh-CN").mods(item.body);
  expect(mods.map((m) => [m.id, m.value])).toEqual([
    ["explicit.stat_3299347043", 78],
    ["explicit.stat_2974417149", 20],
  ]);
  // a mod Tencent's items word otherwise than its site: by either wording
  const index = new StatIndex(STATS, "zh-CN");
  expect(index.match("移动速度加快 25%")).toMatchObject({ id: "explicit.stat_2250533757", value: 25 });
  expect(index.match("25% 移动速度提高")).toMatchObject({ id: "explicit.stat_2250533757", value: 25 });
  // a language with no words for the stats has no mods
  expect(new StatIndex(STATS, "ko").size).toBe(0);
});
