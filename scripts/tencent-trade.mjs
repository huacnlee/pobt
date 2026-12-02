// Writes what a search on Tencent's trade sites (poe.game.qq.com) needs to be made from an English one, which POBT
// does for every search it opens there (`Pob.tencentQuery`, tencent_query.rs):
// - trs/zh-rCN/tencent/names.csv: the English of every unique, base and gem Tencent's Path of Exile site lists, with
//   its Chinese exactly as the site lists it and its kind (`unique`, `base`, `gem`; names.rs). Path of Exile 2's are
//   `scripts/tencent-poe2-names.mjs`'s, from Tencent's client.
// - trs/zh-rCN/tencent/stat-ids.csv and tencent-poe2/stat-ids.csv: the stat ids Tencent's sites list. They are the
//   official site's, but a few of its newer ones Tencent has not; a search with one of those finds nothing.
// - trs/zh-rCN/tencent/statuses.csv and tencent-poe2/statuses.csv: the listing statuses Tencent's sites search by
//   (only "securable", instant buyout); a search by one they do not list ("online", "any") finds nothing.
//
// Tencent's item list (/api/trade/data/items) has only Chinese. The official site's English is Awakened PoE Trade's
// (its items, with each unique's base and each transfigured gem's discriminator); a name's Chinese is the one of the
// words POBT has for it (trs/zh-rCN/tencent/game.csv, the market's names, the translation of POB's screens) that
// Tencent's list has for that kind, else what the list itself pairs: a unique's base is the base Tencent lists that
// unique on; the one unique Tencent lists on a base that nothing else took; a transfigured gem by its gem and
// discriminator; a Vaal gem, an awakened support, a replica, as Tencent words the gem or unique they come from. Run
// again when a league comes out:
//   bun scripts/tencent-trade.mjs
import { readdirSync, readFileSync, writeFileSync } from "fs";

const UA = "Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/120.0 Safari/537.36";
const TENCENT = "https://poe.game.qq.com/api";
const ENGLISH = "https://raw.githubusercontent.com/SnosMe/awakened-poe-trade/master/renderer/public/data/en/items.ndjson";
const TRS = new URL("../trs/zh-rCN/", import.meta.url);
const MARKET = new URL("../src/market/data/names.zh-CN.json", import.meta.url);

async function get(url, init) {
  const res = await fetch(url, init);
  if (!res.ok) throw new Error(`${url}: HTTP ${res.status}`);
  return res.text();
}
const tencent = async (path) => JSON.parse(await get(`${TENCENT}/${path}`, { headers: { "user-agent": UA } })).result;

/** The fields of a CSV line. */
function fields(line) {
  const out = [];
  let field = "";
  let quoted = false;
  for (let i = 0; i < line.length; i++) {
    const c = line[i];
    if (quoted) {
      if (c === '"' && line[i + 1] === '"') (field += '"'), i++;
      else if (c === '"') quoted = false;
      else field += c;
    } else if (c === '"') quoted = true;
    else if (c === ",") out.push(field), (field = "");
    else field += c;
  }
  out.push(field);
  return out.map((f) => f.trim());
}

// ---- the stat ids

const q = (s) => `"${s.replaceAll('"', '""')}"`;
for (const [api, dir] of [["trade", "tencent"], ["trade2", "tencent-poe2"]]) {
  const ids = (await tencent(`${api}/data/stats`)).flatMap((g) => g.entries.map((e) => e.id));
  writeFileSync(new URL(`${dir}/stat-ids.csv`, TRS), [...new Set(ids)].sort().join("\n") + "\n");
  console.log(`${dir}/stat-ids.csv: ${ids.length} stats`);
}

// ---- the statuses: a search whose status a site does not list finds nothing (Tencent's list only "securable",
// instant buyout, which offline sellers' merchant listings answer too)

for (const [api, dir] of [["trade", "tencent"], ["trade2", "tencent-poe2"]]) {
  const groups = await tencent(`${api}/data/filters`);
  const status = groups.flatMap((g) => g.filters ?? []).find((f) => f.id === "status");
  const ids = (status?.option?.options ?? []).map((o) => o.id).filter(Boolean);
  writeFileSync(new URL(`${dir}/statuses.csv`, TRS), ids.join("
") + "
");
  console.log(`${dir}/statuses.csv: ${ids.join(", ")}`);
}

// ---- the names

const [list, english] = await Promise.all([
  tencent("trade/data/items"),
  get(ENGLISH).then((t) => t.split("\n").filter((l) => l.trim()).map((l) => JSON.parse(l))),
]);

// Tencent's: its uniques (Chinese name → its bases), its bases, its gems, its transfigured gems by gem and
// discriminator.
const uniqueBases = new Map();
const bases = new Set();
const gems = new Set();
const transfigured = new Map();
for (const group of list) {
  for (const e of group.entries) {
    if (e.name && e.flags?.unique) uniqueBases.set(e.name, [...(uniqueBases.get(e.name) ?? []), e.type]);
    else if (group.id === "gem" && e.disc && e.text) transfigured.set(`${e.type}|${e.disc}`, e.text);
    else if (group.id === "gem") gems.add(e.type);
    else if (!e.name) bases.add(e.type);
  }
}
const on = { unique: (zh) => uniqueBases.has(zh), base: (zh) => bases.has(zh), gem: (zh) => gems.has(zh) };

// The official site's: uniques with their bases, the bases of items (what can be crafted), the gems.
const uniques = english.filter((r) => r.namespace === "UNIQUE");
const items = english.filter((r) => r.namespace === "ITEM" && r.craftable);
const skills = english.filter((r) => r.namespace === "GEM");

// The words POBT has for each English name: the game's (Tencent's client, then the official one's), the market's
// (Tencent's names of what poe.ninja prices), the translation of POB's screens.
const words = new Map();
const word = (en, zh) => {
  if (!en || !zh) return;
  // Tencent marks a support "（辅）" with full-width brackets ("施法回响（辅）"); these words may write it with half-width
  // ones, as "辅助", or not at all
  const forms = [zh, zh.replace(/[(（](强?辅)[)）]$/, "（$1）")];
  if (/ Support$/.test(en) && !/[(（]强?辅[)）]$/.test(zh)) forms.push(`${zh.replace(/辅助$/, "")}（辅）`);
  words.set(en, [...new Set([...(words.get(en) ?? []), ...forms])]);
};
for (const line of readFileSync(new URL("tencent/game.csv", TRS), "utf8").split(/\r?\n/)) {
  const [en, zh, holes] = fields(line);
  if (!holes) word(en?.replace(/^﻿/, ""), zh);
}
for (const [en, zh] of Object.entries(JSON.parse(readFileSync(MARKET, "utf8")))) word(en, zh);
for (const file of readdirSync(TRS).filter((f) => f.endsWith(".csv")).sort()) {
  for (const line of readFileSync(new URL(file, TRS), "utf8").split(/\r?\n/)) {
    const [en, zh] = fields(line);
    word(en?.replace(/^﻿/, ""), zh);
  }
}

/** The kind's names: English → Chinese, and the Chinese taken. */
const names = { unique: new Map(), base: new Map(), gem: new Map() };
const taken = { unique: new Set(), base: new Set(), gem: new Set() };
const pair = (kind, en, zh) => {
  if (names[kind].has(en) || taken[kind].has(zh) || !on[kind](zh)) return false;
  names[kind].set(en, zh);
  taken[kind].add(zh);
  return true;
};
const byWords = (kind, en) => (words.get(en) ?? []).some((zh) => pair(kind, en, zh));

for (const u of uniques) byWords("unique", u.name);
for (const b of items) byWords("base", b.name);
for (const g of skills) if (!g.tradeDisc) byWords("gem", g.name);

// What Tencent's list pairs, until nothing more is paired.
for (let more = true; more; ) {
  more = false;
  // a unique's base: the base Tencent lists the unique on
  for (const u of uniques) {
    const zh = names.unique.get(u.name);
    const listed = zh && uniqueBases.get(zh);
    if (listed?.length === 1 && !names.base.has(u.unique.base)) more = pair("base", u.unique.base, listed[0]) || more;
  }
  // a replica, as Tencent words its unique
  for (const u of uniques) {
    const original = u.name.startsWith("Replica ") && names.unique.get(u.name.slice(8));
    if (original) more = pair("unique", u.name, `${original}【仿品】`) || more;
  }
  // the one unique on a base that nothing else took, when one English unique on that base is left too
  const left = new Map();
  for (const u of uniques) {
    const base = names.base.get(u.unique.base);
    if (base && !names.unique.has(u.name)) left.set(base, [...(left.get(base) ?? []), u.name]);
  }
  for (const [base, en] of left) {
    const zh = [...uniqueBases].filter(([n, on]) => on.includes(base) && !taken.unique.has(n)).map(([n]) => n);
    if (en.length === 1 && zh.length === 1) more = pair("unique", en[0], zh[0]) || more;
  }
  // a Vaal gem and an awakened support, as Tencent words the gem they come from
  for (const g of skills) {
    if (g.tradeDisc || names.gem.has(g.name)) continue;
    const vaal = g.name.match(/^Vaal (.+)$/)?.[1];
    if (vaal && names.gem.has(vaal)) more = pair("gem", g.name, `瓦尔：${names.gem.get(vaal)}`) || more;
    const awakened = g.name.match(/^Awakened (.+ Support)$/)?.[1];
    const zh = awakened && names.gem.get(awakened);
    if (zh) more = pair("gem", g.name, zh.replace(/（辅）$/, "（强辅）")) || more;
  }
}

// A transfigured gem: Tencent's text for its gem and discriminator.
for (const g of skills) {
  const gem = g.tradeDisc && names.gem.get(g.gem?.normalVariant);
  const zh = gem && transfigured.get(`${gem}|${g.tradeDisc}`);
  if (zh && !names.gem.has(g.name)) names.gem.set(g.name, zh);
}

const rows = [];
for (const kind of ["unique", "base", "gem"]) {
  for (const [en, zh] of [...names[kind]].sort(([a], [b]) => a.localeCompare(b))) rows.push(`${q(en)},${q(zh)},${kind}`);
}
writeFileSync(new URL("tencent/names.csv", TRS), rows.join("\n") + "\n");

const missing = (kind, all) => all.filter((r) => !names[kind].has(r.name)).map((r) => r.name);
for (const [kind, all] of [["unique", uniques], ["base", items], ["gem", skills]]) {
  const not = missing(kind, all);
  console.log(`${kind}: ${names[kind].size} of ${all.length} named${not.length ? `; not named: ${not.join(", ")}` : ""}`);
}
const unused = (kind, set) => [...set].filter((zh) => !taken[kind].has(zh));
console.log(`Tencent's not named: uniques ${unused("unique", uniqueBases.keys()).length}, bases ${unused("base", bases).length}, gems ${unused("gem", gems).length}`);
