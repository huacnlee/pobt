// Says the rewards of Path of Exile 2's campaign (facts-poe2.json) as the game's own tables do, in each language, where the
// site they come from lacks a language, leaves English in it, or is behind the game: gems by their level's item, gold by
// the quest reward's name, what stays with the character by the words of the item that gives it.
// After leveling-facts.mjs (which writes the file anew), when a league changes the campaign:
//   bun scripts/leveling-rewards.mjs "C:/WeGameApps/WeGameApps/rail_apps/流放之路：降临(2002052)"
import { readFileSync, writeFileSync } from "fs";
import { official, SCHEMA, table, tencent } from "./poe2-tables.mjs";
import { unpriced } from "./unpriced.mjs";

const FILE = new URL("../src/leveling/data/facts-poe2.json", import.meta.url);
const folder = process.argv[2];
if (!folder) {
  console.error('usage: bun scripts/leveling-rewards.mjs "<流放之路：降临 folder>"');
  process.exit(2);
}
const facts = JSON.parse(readFileSync(FILE, "utf8"));
const schema = await (await fetch(SCHEMA)).json();
const client = await official();
const cn = await tencent(folder);
const LANGS = { en: [client, ""], "zh-rCN": [cn, "Simplified Chinese"], "zh-rTW": [client, "Traditional Chinese"], "ko-KR": [client, "Korean"] };

/** The game's words of a row, by language: `<table>` by its id, without the markup of its links. */
const read = {};
for (const [name, column] of [["ClientStrings", "Text"], ["BaseItemTypes", "Name"], ["QuestRewardType", "Name"]]) {
  read[name] = {};
  for (const [lang, [loader, dir]] of Object.entries(LANGS))
    read[name][lang] = new Map((await table(loader, schema, dir, name, ["Id", column])).map((r) => [r.Id, unpriced(r[column].replace(/\[(?:[^\]|]*\|)?([^\]|]*)\]/g, "$1"))]));
}
function said(name, id, change = (words) => words) {
  const out = {};
  for (const lang of Object.keys(LANGS)) {
    const words = read[name][lang].get(id);
    if (!words) throw new Error(`${name} has no ${id} in ${lang}`);
    out[lang] = change(words);
  }
  return out;
}
const gems = new Map([...read.BaseItemTypes.en].filter(([id]) => /\/SkillGemUncut\d+$/.test(id)).map(([id, name]) => [Number(/\(Level (\d+)\)/.exec(name)[1]), id]));

/** What stays with the character, by the item that gives it: every place that gives the same says the same. */
const LASTING = {
  "Grants Two Weapon Set Passive Skill Points": "ItemFunctionCrowbellSkillBook",
  "+10% to Lightning Resistance": "ItemFunctionDigestedSulphitePotion",
  "+10% to Fire Resistance": "ItemFunctionBurningHeart",
  "+10% to Cold Resistance": "ItemFunctionCroneDrop",
  "+20 to maximum Life": "ItemFunctionManorGargoyleDrop",
  "+30 to Spirit": "ItemFunctionSpiritDraught1",
  "+40 to Spirit": "ItemFunctionSpiritDraught3",
  "+30% increased Global Armour, Evasion and Energy Shield": "ItemFunctionAct4KaomTotem",
};
/** "Grants +10% to Cold Resistance" is what a quest does; a reward is only "+10% to Cold Resistance". */
const bare = (words) => words.replace(/^(?:Grants|使|賦予|給予|获得)\s*/, "").replace(/\s*부여$/, "").replace(/^two /, "Two ");

function reword(reward) {
  const { en } = reward.text;
  const level = /^Uncut Skill Gem Level (\d+)$/.exec(en)?.[1];
  const gold = /^(\d+) Gold$/.exec(en)?.[1];
  if (level) reward.text = said("BaseItemTypes", gems.get(Number(level)));
  else if (gold) reward.text = said("QuestRewardType", "GoldReward", (words) => `${gold} ${words}`);
  else if (LASTING[en]) reward.text = said("ClientStrings", LASTING[en], bare);
}

// two quests give a Book of Specialisation since 1.0 (QuestRewards), where the site still has the book before it
for (const [key, item] of [["1:The_Lost_Lute", "ItemFunctionUnaSkillBook"], ["2:Traditions_Toll", "ItemFunctionFinalLetterSkillBook"]])
  facts.quests[key].rewards = [{ kind: "passive", text: said("ClientStrings", item, bare) }];
for (const area of Object.values(facts.areas)) for (const point of area.points ?? []) point.gives.forEach(reword);
for (const quest of Object.values(facts.quests)) {
  quest.rewards?.forEach(reword);
  // a book of points named as an item too is one book
  if (quest.rewards) quest.rewards = quest.rewards.filter((r) => r.kind !== "item" || !quest.rewards.some((x) => x.kind === "passive" && x.text.en === r.text.en));
}
writeFileSync(FILE, JSON.stringify(facts) + "\n");

const all = [...Object.values(facts.areas).flatMap((a) => (a.points ?? []).flatMap((p) => p.gives)), ...Object.values(facts.quests).flatMap((q) => q.rewards ?? [])];
console.log(`facts-poe2.json: ${all.length} rewards`);
for (const words of new Set(all.map((r) => JSON.stringify(r.text)))) {
  const text = JSON.parse(words);
  for (const lang of Object.keys(LANGS)) if (!text[lang] || (lang !== "en" && /[A-Za-z]{3}/.test(text[lang]))) console.log(`  "${text.en}" in ${lang}: ${text[lang] ?? "not said"}`);
}
