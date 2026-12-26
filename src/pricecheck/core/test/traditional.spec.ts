import { expect, test } from "bun:test";
import { parseItem, SITE_WORDS, searchedNames, siteNamed } from "../item";
import { defaultFilters, searchOf, startMods, staticIdOf } from "../price";
import { type SiteStat, StatIndex } from "../stats";

// The official client's Traditional Chinese, searched on the official site (issue #61): its names in English, its mods
// as the site's stats by the dictionary's Traditional Chinese of them (`tw`, as ext/pobt-native's trade_stats.rs gives
// it from trs/zh-rTW/statDescriptions.csv).
const STATS: SiteStat[] = [
  { id: "explicit.stat_3299347043", text: "+# to maximum Life", type: "explicit", zh: ["+# 最大生命"], tw: ["# 最大生命"] },
  { id: "explicit.stat_3372524247", text: "+#% to Fire Resistance", type: "explicit", zh: ["+#% 火焰抗性"], tw: ["#% 火焰抗性"] },
  { id: "explicit.stat_210067635", text: "#% increased Attack Speed (Local)", type: "explicit", tw: ["增加 #% 攻擊速度"] },
  { id: "explicit.stat_3035140377", text: "+# to Level of all Attack Skills", type: "explicit", tw: ["全部攻擊技能等級 #"] },
  { id: "explicit.stat_983749596", text: "#% increased maximum Life", type: "explicit", tw: ["最大生命增加 #%"] },
];

const RING = "物品種類: 戒指\n稀有度: 稀有\n末日之環\n紅玉戒指\n--------\n物品等級: 81\n--------\n+85 最大生命\n+35% 火焰抗性\n最大生命減少 5%";

test("the official client's Traditional Chinese is searched on the official site, in English", () => {
  expect(SITE_WORDS["zh-TW"]).toEqual({ site: "en", trs: "zh-rTW" });
  // Tencent's and Kakao's clients play on their own realms' sites
  expect(SITE_WORDS["zh-CN"]).toBeUndefined();
  expect(SITE_WORDS.ko).toBeUndefined();
});

test("a Traditional Chinese item's mods as the site's stats, in the client's words", () => {
  const item = parseItem(RING)!;
  expect(item.language).toBe("zh-TW");
  const index = new StatIndex(STATS, "zh-TW");
  expect(index.size).toBeGreaterThan(0);
  const mods = index.mods(item.body);
  expect(mods.map((m) => [m.id, m.text, m.value])).toEqual([
    ["explicit.stat_3299347043", "+85 最大生命", 85],
    ["explicit.stat_3372524247", "+35% 火焰抗性", 35],
    // 減少 for 增加: negated
    ["explicit.stat_983749596", "最大生命減少 5%", -5],
  ]);
  expect(index.match("增加 20% 攻擊速度")).toMatchObject({ id: "explicit.stat_210067635", value: 20 });
  expect(index.match("全部攻擊技能等級 +2")).toMatchObject({ id: "explicit.stat_3035140377", value: 2 });
  // Tencent's words are not the Traditional client's
  expect(new StatIndex(STATS, "zh-CN").match("增加 20% 攻擊速度")).toBeNull();
});

test("the names a search names an item by", () => {
  const unique = parseItem("物品種類: 弓\n稀有度: 傳奇\n裂心\n反曲弓\n--------\n物品等級: 20")!;
  expect(searchedNames(unique)).toEqual(["裂心", "反曲弓"]);
  expect(searchedNames(parseItem(RING)!)).toEqual(["紅玉戒指"]);
  expect(searchedNames(parseItem("物品種類: 通貨\n稀有度: 通貨\n崇高石\n--------\n堆疊數量: 3/20")!)).toEqual(["崇高石"]);
  // a magic item's name is its base among its affixes': none
  expect(searchedNames(parseItem("物品種類: 戒指\n稀有度: 魔法\n健康的紅玉戒指\n--------\n物品等級: 20")!)).toEqual([]);
});

test("a Traditional Chinese unique searched by its English name and base, shown as it was copied", () => {
  const copied = parseItem("物品種類: 弓\n稀有度: 傳奇\n裂心\n反曲弓\n--------\n物品等級: 20")!;
  const item = siteNamed(copied, "en", ["Splinterheart", "Recurve Bow"]);
  expect(item.name).toBe("裂心");
  expect(item.base).toBe("反曲弓");
  expect(item.site).toEqual({ language: "en", name: "Splinterheart", base: "Recurve Bow", missing: [] });
  const { query } = searchOf(item, defaultFilters(item, []), "poe2");
  expect(query.name).toBe("Splinterheart");
  expect(query.type).toBe("Recurve Bow");
});

test("a Traditional Chinese rare searched by its English base and its mods' stat ids", () => {
  const copied = parseItem(RING)!;
  const item = siteNamed(copied, "en", ["Ruby Ring"]);
  const mods = startMods(item, new StatIndex(STATS, "zh-TW").mods(item.body), []);
  const { query } = searchOf(item, { ...defaultFilters(item, mods), byCategory: false }, "poe2");
  expect(query.name).toBeUndefined();
  expect(query.type).toBe("Ruby Ring");
  const stats = (query.stats as { filters: { id: string; value: { min?: number } }[] }[])[0].filters;
  expect(stats.map((s) => s.id)).toEqual(["explicit.stat_3299347043", "explicit.stat_3372524247", "explicit.stat_983749596"]);
  expect(stats[0].value.min).toBe(76.5);
});

test("a Traditional Chinese currency found on the bulk exchange by its English name", () => {
  const copied = parseItem("物品種類: 通貨\n稀有度: 通貨\n崇高石\n--------\n堆疊數量: 3/20")!;
  const item = siteNamed(copied, "en", ["Exalted Orb"]);
  expect(staticIdOf(item.site!.name, [{ id: "exalted", text: "Exalted Orb" }])).toBe("exalted");
});

test("a name the dictionary has no English for is kept as missing, not searched in Chinese", () => {
  const copied = parseItem("物品種類: 弓\n稀有度: 傳奇\n裂心\n符鍛反曲弓\n--------\n物品等級: 20")!;
  const item = siteNamed(copied, "en", ["Splinterheart", null]);
  expect(item.site?.missing).toEqual(["符鍛反曲弓"]);
});
