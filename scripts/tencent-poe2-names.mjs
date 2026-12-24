// Writes trs/zh-rCN/tencent-poe2/game.csv: the English of every unique, base and gem Tencent's Path of Exile 2 trade
// site lists, and of what its currency exchange lists (runes, soul cores, talismans, currency: bases of the game too),
// with its Chinese and its kind (`unique`, `base`, `gem`), which POBT names them by in a search there (`Pob.gameNames`,
// names.rs) and the dictionary words them by where its other files have not.
// Tencent's lists (https://poe.game.qq.com/api/trade2/data/items, …/data/static) have only Chinese, and no ids to join the official
// English list by; Tencent's client (流放之路：降临) has both languages, row for row: Data/Balance (English) and
// Data/Balance/Simplified Chinese, the bases and gems in BaseItemTypes (joined by their Id), the uniques' names in
// Words (by their row, the English name in both). The client is read with pathofexile-dat (its bundles, MIT), which
// Bun installs on its own; a row is written when its Chinese is on the trade site. Run again when a league comes out,
// with the client updated:
// Also trs/zh-rCN/tencent-poe2/art/client.csv: every base item of the client by its picture's path (the ItemVisualIdentity
// its row refers to), with its English and Chinese, which WeGame's characters are read back by (wegame.rs): art.csv
// beside it, from Exiled Exchange 2, has no picture for many of them.
// And trs/zh-rCN/tencent-poe2/client/allocates.csv: what an anointment says, for every notable passive ("Allocates
// Heavy Buffer", "配置 沉重缓冲"), which those characters' amulets are read back by.
//   bun scripts/tencent-poe2-names.mjs "C:/WeGameApps/WeGameApps/rail_apps/流放之路：降临(2002052)"
import { existsSync, mkdirSync, readFileSync, writeFileSync } from "fs";
import { readFile } from "fs/promises";
import { join } from "path";
import { FileLoader } from "pathofexile-dat/bundles.js";

const TENCENT = "https://poe.game.qq.com/api/trade2/data/items";
// The currency exchange's items: each entry's `text` its Chinese name.
const TENCENT_STATIC = "https://poe.game.qq.com/api/trade2/data/static";
// The official English names, to check the client's English by.
const ENGLISH = "https://raw.githubusercontent.com/Kvan7/Exiled-Exchange-2/master/renderer/public/data/en/items.ndjson";
const SCHEMA = "https://github.com/poe-tool-dev/dat-schema/releases/download/latest/schema.min.json";
const UA = "Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/120.0 Safari/537.36";
const OUT = new URL("../trs/zh-rCN/tencent-poe2/game.csv", import.meta.url);
const ART = new URL("../trs/zh-rCN/tencent-poe2/art/client.csv", import.meta.url);
const ALLOCATES = new URL("../trs/zh-rCN/tencent-poe2/client/allocates.csv", import.meta.url);
// Words.Wordlist of the uniques' names.
const UNIQUE_NAMES = 6;

const game = process.argv[2];
if (!game) {
  console.error('usage: bun scripts/tencent-poe2-names.mjs "<流放之路：降临 folder>"');
  process.exit(2);
}

async function get(url, init) {
  const res = await fetch(url, init);
  if (!res.ok) throw new Error(`${url}: HTTP ${res.status}`);
  return res.text();
}

const loader = await FileLoader.create({ fetchFile: (name) => readFile(join(game, "Bundles2", name)) });
const schema = JSON.parse(await get(SCHEMA));

// A column's size in a row of a .datc64.
const SIZE = { bool: 1, u16: 2, i16: 2, u32: 4, i32: 4, f32: 4, enumrow: 4, string: 8, row: 8, foreignrow: 16 };

/** The `columns` (i32 or string ones) of Path of Exile 2's `table` in `dir`, by row. Strings are read to their first
 * NUL: Tencent's Chinese end in two bytes, not the four pathofexile-dat's reader waits for. */
async function table(dir, name, columns) {
  const file = Buffer.from(await loader.getFileContents(`${dir}/${name}.datc64`));
  const rows = file.readUInt32LE(0);
  const data = file.indexOf(Buffer.from("bbbbbbbbbbbbbbbb", "hex"), 4);
  const width = (data - 4) / rows;
  const spec = schema.tables.find((t) => t.name === name && t.validFor & 2);
  const at = {};
  let offset = 0;
  for (const c of spec.columns) {
    if (columns.includes(c.name)) at[c.name] = { offset, type: c.type };
    offset += c.array ? 16 : SIZE[c.type];
  }
  const text = (o) => {
    let end = data + o;
    while (end + 1 < file.length && (file[end] || file[end + 1])) end += 2;
    return file.toString("utf16le", data + o, end);
  };
  return Array.from({ length: rows }, (_, i) =>
    Object.fromEntries(
      columns.map((c) => {
        const p = 4 + i * width + at[c].offset;
        if (at[c].type === "bool") return [c, file[p] === 1];
        // a row's number; none is 0xfefefefe
        return [c, at[c].type === "string" ? text(Number(file.readBigUInt64LE(p))) : file.readInt32LE(p)];
      }),
    ),
  );
}

// Tencent's client follows some names with a note in ‹›, as "贪欲之记 ‹0.7C›", which is no part of the name.
const clean = (s) => s.replace(/\s*‹[^›]*›$/, "").trim();

/** English → Chinese of a table in both languages, rows checked to be the same row by `key`; `keep` picks the rows
 * by their English `columns`. */
async function pairs(name, key, en, zh, keep = () => true, columns = []) {
  const [english, chinese] = await Promise.all([
    table("Data/Balance", name, [key, en, ...columns]),
    table("Data/Balance/Simplified Chinese", name, [key, zh]),
  ]);
  if (english.length !== chinese.length) throw new Error(`${name}: ${english.length} English rows, ${chinese.length} Chinese`);
  return english.flatMap((row, i) => {
    if (row[key] !== chinese[i][key]) throw new Error(`${name} row ${i}: ${row[key]} is ${chinese[i][key]} in Chinese`);
    // "[DNT]": the game's own placeholders ("do not translate"), on no item
    return keep(row) && row[en] && !row[en].startsWith("[DNT]") && chinese[i][zh] ? [[clean(row[en]), clean(chinese[i][zh])]] : [];
  });
}

const [bases, uniques, tencent, exchange, official] = await Promise.all([
  pairs("BaseItemTypes", "Id", "Name", "Name"),
  // a unique's name is its Words.Text2; its Text is English in both languages
  pairs("Words", "Text", "Text2", "Text2", (row) => row.Wordlist === UNIQUE_NAMES, ["Wordlist"]),
  get(TENCENT, { headers: { "user-agent": UA } }).then((t) => JSON.parse(t).result),
  get(TENCENT_STATIC, { headers: { "user-agent": UA } }).then((t) => JSON.parse(t).result),
  get(ENGLISH).then((t) => t.split("\n").filter((l) => l.trim()).map((l) => JSON.parse(l))),
]);

const byChinese = (list) => {
  const map = new Map();
  for (const [en, zh] of list) map.set(zh, [...(map.get(zh) ?? []), en]);
  return map;
};
const baseOf = byChinese(bases);
const uniqueOf = byChinese(uniques);
const known = new Set(official.map((r) => r.refName));

// A row for each English name and kind, `unique`, `base` or `gem` (names.rs): one name may be two things with their
// own words ("Briarpatch", a unique and a gem).
const rows = [];
const seen = new Map();
const conflicts = [];
const add = (en, zh, kind) => {
  const key = `${kind}:${en}`;
  if (seen.has(key)) {
    if (seen.get(key) !== zh) conflicts.push(`${en} (${kind}): ${seen.get(key)} / ${zh}`);
    return;
  }
  seen.set(key, zh);
  rows.push([en, zh, kind]);
};

// What the trade site lists, by kind: paired, and what has no pair.
const kinds = { unique: [0, []], base: [0, []], gem: [0, []] };
const count = (kind, zh, english) => {
  const k = kinds[kind];
  if (!english?.length) return k[1].push(zh);
  k[0]++;
  for (const en of english) add(en, zh, kind);
};
for (const category of tencent) {
  for (const entry of category.entries) {
    if (entry.name) count("unique", entry.name, uniqueOf.get(entry.name));
    count(category.id === "gem" ? "gem" : "base", entry.type, baseOf.get(entry.type));
  }
}
// the exchange's: bases (a rune, a soul core); what is no base of the client (a league's tokens) has no pair
const exchangeUnpaired = [];
for (const category of exchange) {
  for (const entry of category.entries) {
    const english = entry.text && baseOf.get(clean(entry.text));
    if (english?.length) for (const en of english) add(en, clean(entry.text), "base");
    else if (entry.text) exchangeUnpaired.push(entry.text);
  }
}

// What the file had that the site lists no more (a base renamed, a league's unique gone) stays, after the rest: older
// builds still have those items.
let kept = 0;
if (existsSync(OUT)) {
  for (const line of readFileSync(OUT, "utf8").split(/\r?\n/)) {
    const m = line.match(/^"((?:[^"]|"")*)","((?:[^"]|"")*)",(\w+)$/);
    if (!m) continue;
    const [en, zh, kind] = [m[1].replaceAll('""', '"'), m[2].replaceAll('""', '"'), m[3]];
    if (!seen.has(`${kind}:${en}`)) {
      add(en, zh, kind);
      kept++;
    }
  }
}
if (kept) console.log(`${kept} names the site lists no more, kept from the file`);

mkdirSync(new URL(".", OUT), { recursive: true });
const q = (s) => `"${s.replaceAll('"', '""')}"`;
writeFileSync(OUT, rows.map(([en, zh, kind]) => `${q(en)},${q(zh)},${kind}`).join("\n") + "\n");

// the bases by their picture (gems, which a character's skills name, are art.csv's)
const [visuals, english, chinese] = await Promise.all([
  table("Data/Balance", "ItemVisualIdentity", ["DDSFile"]),
  table("Data/Balance", "BaseItemTypes", ["Name", "ItemVisualIdentity"]),
  table("Data/Balance/Simplified Chinese", "BaseItemTypes", ["Name"]),
]);
const arts = new Set();
english.forEach((row, i) => {
  const art = visuals[row.ItemVisualIdentity]?.DDSFile.match(/^Art\/(2DItems\/(?!Gems\/).+)\.dds$/)?.[1];
  const [en, zh] = [clean(row.Name), clean(chinese[i].Name)];
  if (art && en && zh && !en.startsWith("[DNT]")) arts.add([art, "ITEM", en, zh].map(q).join(","));
});
writeFileSync(ART, [...arts].sort().join("\n") + "\n");
console.log(`${arts.size} bases by their picture: ${ART.pathname}`);

// the notables of the tree (an ascendancy's cannot be anointed), and those only an anointment gives
const NONE = -0x01010102;
const passives = await pairs("PassiveSkills", "Id", "Name", "Name", (row) => row.IsNotable && row.Ascendancy === NONE && !row.Id.startsWith("atlas"), ["IsNotable", "Ascendancy"]);
const allocates = new Map();
for (const [en, zh] of passives) if (/[⺀-鿿]/.test(zh) && !en.startsWith("[DNT")) allocates.set(`${en}\t${zh}`, [en, zh]);
mkdirSync(new URL(".", ALLOCATES), { recursive: true });
writeFileSync(ALLOCATES, [...allocates.values()].map(([en, zh]) => `${q(`Allocates ${en}`)},${q(`配置 ${zh}`)}`).sort().join("\n") + "\n");
const oneChinese = [...byChinese([...allocates.values()])].filter(([, english]) => english.length > 1);
console.log(`${allocates.size} notables; one Chinese for several: ${oneChinese.map(([zh, english]) => `${zh} (${english.join(", ")})`).join("; ")}`);

for (const [kind, [paired, unpaired]] of Object.entries(kinds)) {
  console.log(`${kind}: ${paired} paired, ${unpaired.length} not in the client${unpaired.length ? `: ${[...new Set(unpaired)].join(", ")}` : ""}`);
}
if (exchangeUnpaired.length) console.log(`exchange: ${exchangeUnpaired.length} not bases of the client`);
const strange = rows.filter(([en]) => !known.has(en)).map(([en]) => en);
console.log(`${rows.length} names, ${rows.length - strange.length} of them in the official English list`);if (strange.length) console.log(`not in the official English list: ${strange.join(", ")}`);
if (conflicts.length) console.log(`two Chinese for one English of one kind (the first kept): ${conflicts.join("; ")}`);
console.log(OUT.pathname);
