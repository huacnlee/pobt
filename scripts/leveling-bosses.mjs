// Writes src/leveling/data/bosses-poe2.json: of each boss of Path of Exile 2's campaign (facts-poe2.json names them),
// what it resists and is weak to (the game's own tables: MonsterVarieties, MonsterTypes, MonsterResistances), the
// damage it deals where the guide says it (guide-poe2.json's "Boss Info"), and its portrait on the world map where the
// client has one (`art`: its file under WorldMap/, read by campaign_art.rs from the player's own client); and the names
// of the items the guide names (BaseItemTypes), in each language, for their pictures beside its steps.
// After leveling-facts.mjs and leveling-guides.mjs, when a league changes the campaign or the guide:
//   bun scripts/leveling-bosses.mjs "C:/WeGameApps/WeGameApps/rail_apps/流放之路：降临(2002052)"
import { readFileSync, writeFileSync } from "fs";
import { official, SCHEMA, table, tencent } from "./poe2-tables.mjs";
import { unpriced } from "./unpriced.mjs";

const DATA = new URL("../src/leveling/data/", import.meta.url);
const folder = process.argv[2];
if (!folder) {
  console.error('usage: bun scripts/leveling-bosses.mjs "<流放之路：降临 folder>"');
  process.exit(2);
}
const read = (name) => JSON.parse(readFileSync(new URL(name, DATA), "utf8"));
const [campaign, facts, guide] = ["poe2.json", "facts-poe2.json", "guide-poe2.json"].map(read);
/** What a boss's name is joined by across the sources: "Queen of Filth" and "The Queen of Filth" are the same. */
const key = (s) => s.toLowerCase().replace(/\bthe\b/g, "").replace(/[^a-z]/g, "");

const schema = await (await fetch(SCHEMA)).json();
const client = await official();
const cn = await tencent(folder);
const rows = (name, columns) => table(client, schema, "", name, columns);

// ---- what each boss resists

const varieties = await rows("MonsterVarieties", ["Id", "Name", "MonsterType"]);
const types = await rows("MonsterTypes", ["MonsterResistances"]);
const ELEMENTS = ["Fire", "Cold", "Lightning", "Chaos"];
const resistances = await rows("MonsterResistances", ["Id", ...ELEMENTS.map((e) => `${e}1`)]);
/** The boss as the campaign has it: its other forms are its minions and copies, a map's, an old difficulty's. */
const COPY = /Minion|Clone|Apparition|Trap|Map|Standalone|Beachhead|Invasion|Cruel|Test/i;
function defences(name) {
  const own = varieties.filter((v) => v.Name === name && !COPY.test(v.Id.split("/").pop()));
  // only what all its forms (a fight's phases) share
  const each = own.map((v) => {
    const sum = Object.fromEntries(ELEMENTS.map((e) => [e, 0]));
    for (const r of types[v.MonsterType].MonsterResistances) for (const e of ELEMENTS) sum[e] += resistances[r][`${e}1`][0] ?? 0;
    return sum;
  });
  const all = (test) => (each.length ? ELEMENTS.filter((e) => each.every((s) => test(s[e]))).map((e) => e.toLowerCase()) : []);
  return { forms: own.length, resists: all((n) => n > 0), weak: all((n) => n < 0) };
}

// ---- what the guide says each deals

const DAMAGE = { Physical: "physical", Fire: "fire", Cold: "cold", Lightning: "lightning", Chaos: "chaos" };
const deals = new Map();
for (const text of Object.values(guide.texts)) {
  const lines = (text.en ?? "").replace(/<[^>]+>/g, "").split("\n").map((l) => l.trim()).filter(Boolean);
  lines.forEach((l, i) => {
    const said = /^Damage: (.+)$/.exec(l);
    if (said) deals.set(key(lines[i - 1]), said[1].split(/,\s*/).map((d) => DAMAGE[d]).filter(Boolean));
  });
}

// ---- its portrait: its pin's, in the act's folder

const pins = await rows("MapPins", ["Id", "Name", "Act", "WorldAreasKeys", "ParentMapPin", "MetadataId"]);
const areas = await rows("WorldAreas", ["Id"]);
const images = Buffer.from(await client.getFileContents("Art/UIImages1.txt")).toString("utf16le");
const portraits = new Set([...images.matchAll(/InGame\/WorldMap\/(Act\d\/WorldMapContent\w+)"/g)].map((m) => m[1]));
function portrait(area, name) {
  const own = pins.filter((p) => p.ParentMapPin !== null && pins[p.ParentMapPin].WorldAreasKeys.some((r) => areas[r].Id === area));
  const mine = own.filter((p) => key(p.Name).includes(key(name)) || key(name).includes(key(p.Name)));
  for (const p of mine)
    for (const word of [p.Id.split("_").pop(), p.MetadataId.split("/MapPin").pop(), name.replace(/^The /, "").replace(/\W/g, "")]) {
      const file = `Act${p.Act}/WorldMapContent${word}`;
      if (!/Slain$|Done$/.test(word) && portraits.has(file)) return `${p.Act}${word}`;
    }
}

const bosses = {};
const lacking = { damage: [], portrait: [], monster: [] };
for (const { areas: ids } of campaign.acts)
  for (const id of ids)
    for (const { en } of facts.areas[id]?.bosses ?? []) {
      const { forms, resists, weak } = defences(en);
      const hits = deals.get(key(en));
      const art = portrait(id, en) ?? bosses[en]?.art;
      if (!forms) lacking.monster.push(en);
      if (!hits) lacking.damage.push(en);
      if (!art) lacking.portrait.push(en);
      bosses[en] = { ...(art ? { art } : {}), ...(hits?.length ? { hits } : {}), ...(resists.length ? { resists } : {}), ...(weak.length ? { weak } : {}) };
    }

// ---- the items the guide names

const base = await rows("BaseItemTypes", ["Id", "Name"]);
const names = {};
for (const [lang, loader, dir] of [["zh-rTW", client, "Traditional Chinese"], ["ko-KR", client, "Korean"], ["zh-rCN", cn, "Simplified Chinese"]])
  names[lang] = new Map((await table(loader, schema, dir, "BaseItemTypes", ["Id", "Name"])).map((r) => [r.Id, unpriced(r.Name)]));
const said = Object.values(guide.texts).map((t) => t.en ?? "").join("\n");
const items = {};
for (const { Id, Name } of base) {
  // of two words or more: "Bow" or "Ring" in a sentence is no item's name
  if (!/^[A-Z][\w']+ .*\w$/.test(Name) || items[Name] || !said.includes(Name)) continue;
  items[Name] = { en: Name, ...Object.fromEntries(Object.entries(names).flatMap(([lang, by]) => (by.get(Id) ? [[lang, by.get(Id)]] : []))) };
}

writeFileSync(new URL("bosses-poe2.json", DATA), JSON.stringify({ bosses, items }) + "\n");
console.log(`bosses-poe2.json: ${Object.keys(bosses).length} bosses, ${Object.keys(items).length} items: ${Object.keys(items).join(", ")}`);
for (const [what, list] of Object.entries(lacking)) console.log(`  no ${what}: ${[...new Set(list)].join("; ")}`);
