// Writes trs/<language>/item_names.csv: what the dictionary needs to word a magic item's name ("Alchemist's Diamond
// Flask of Incision") as the game does, and the bases the language's other files lack. Its rows have a third column,
// their kind:
// - `prefix`, `suffix`: the names of the affixes a magic item's name is made of (Mods.Name of the prefixes and
//   suffixes of items, not monsters'), the one the game gives most of an English name's mods when it gives several;
// - `format`: how the game puts the names together (ClientStrings MagicNamePrefix, MagicNameSuffix,
//   MagicNamePrefixSuffix, MagicNamePrefixPrefix, MagicNameSuffixSuffix), {0} the base's, {1} and {2} the affixes';
// - `base`: the name of a base Path of Building has items of (BaseItemTypes: gear, flasks, jewels, gems, viscera) no
//   other file of the language has: a league's new bases.
// The English and Traditional Chinese (zh-rTW) and Korean (ko-KR) are the official client's own, read from Grinding
// Gear Games' patch server (its newest version, as poe-tool-dev/latest-patch-version gives it) with pathofexile-dat
// (its bundles, MIT), which Bun installs on its own. That client has no Simplified Chinese: zh-rCN's affixes are the
// words the dictionary has for them (Flask_tag.csv's, the Tencent files'), and its formats Tencent's client's, of
// Path of Exile 2 (流放之路：降临, the same engine and words as Tencent's Path of Exile), read when its folder is given;
// without it, the formats zh-rCN's file has are kept. Run again when a league comes out:
//   bun scripts/magic-names.mjs ["C:/WeGameApps/WeGameApps/rail_apps/流放之路：降临(2002052)"]
// The patch server's bundles are kept in the cache folder (the system's temp folder by default): --cache <dir>.
import { existsSync, mkdirSync, readdirSync, readFileSync, writeFileSync } from "fs";
import { tmpdir } from "os";
import { join } from "path";
import { fileURLToPath } from "url";
import { FileLoader } from "pathofexile-dat/bundles.js";

const LATEST = "https://raw.githubusercontent.com/poe-tool-dev/latest-patch-version/main/latest.txt";
const SCHEMA = "https://github.com/poe-tool-dev/dat-schema/releases/download/latest/schema.min.json";
const TRS = fileURLToPath(new URL("../trs/", import.meta.url));
const OUT = "item_names.csv";
// The official client's languages: their folder under Data/ and in trs/.
const OFFICIAL = { "zh-rTW": "Traditional Chinese", "ko-KR": "Korean" };
const FORMATS = ["MagicNamePrefix", "MagicNameSuffix", "MagicNamePrefixSuffix", "MagicNamePrefixPrefix", "MagicNameSuffixSuffix"];
// Mods.GenerationType of a prefix and a suffix; Mods.Domain of monsters', which no item has.
// The bases Path of Building has items of, by their folder (BaseItemTypes.Id "Metadata/Items/<folder>/..."): not
// currency, maps, cards and the rest, whose short names ("Gold", "Map") other screens' words would take.
const ITEM_FOLDERS = new Set([
  "weapons", "armours", "amulet", "amulets", "rings", "belts", "quivers", "trinkets", "flasks", "tinctures", "jewels",
  "animalcharms", "viscera", "deepwater", "gems",
]);
const PREFIX = 1;
const SUFFIX = 2;
const MONSTER = 3;

const args = process.argv.slice(2);
const at = args.indexOf("--cache");
const cacheRoot = at >= 0 ? args.splice(at, 2)[1] : join(tmpdir(), "pobt-cdn");
const tencentPoe2 = args[0];

async function get(url) {
  const res = await fetch(url);
  if (!res.ok) throw new Error(`${url}: HTTP ${res.status}`);
  return res;
}

const version = (await (await get(LATEST)).text()).trim();
const cache = join(cacheRoot, version);
mkdirSync(cache, { recursive: true });
const cached = async (name, url) => {
  const file = join(cache, name.replaceAll("/", "_"));
  if (existsSync(file)) return readFileSync(file);
  const data = Buffer.from(await (await get(url)).arrayBuffer());
  writeFileSync(file, data);
  return data;
};
const schema = JSON.parse((await cached("schema.min.json", SCHEMA)).toString("utf8"));
const official = await FileLoader.create({ fetchFile: (name) => cached(name, `https://patch.poecdn.com/${version}/Bundles2/${name}`) });

// A column's size in a row of a .datc64.
const SIZE = { bool: 1, u8: 1, u16: 2, i16: 2, u32: 4, i32: 4, f32: 4, enumrow: 4, string: 8, row: 8, foreignrow: 16, u64: 8, i64: 8 };

/** The `columns` (strings, numbers and enums) of a table (`path`, without `.datc64`) of the game `poe` (1 or 2), by
 * row. Strings are read to their first NUL: Tencent's Chinese end in two bytes, not the four pathofexile-dat's reader
 * waits for. `wider`: the file's rows may be longer than the schema's (Tencent's client a version past it, its new
 * columns after the ones read: what reads them checks what it reads). */
async function table(loader, poe, path, columns, wider = false) {
  const name = path.split("/").pop();
  const file = Buffer.from(await loader.getFileContents(`${path}.datc64`));
  const rows = file.readUInt32LE(0);
  const data = file.indexOf(Buffer.from("bbbbbbbbbbbbbbbb", "hex"), 4);
  const width = (data - 4) / rows;
  const spec = schema.tables.find((t) => t.name === name && t.validFor & poe);
  const where = {};
  let offset = 0;
  for (const c of spec.columns) {
    if (columns.includes(c.name)) where[c.name] = { offset, type: c.type };
    offset += c.array ? 16 : SIZE[c.type];
  }
  if (offset !== width && !(wider && offset < width)) throw new Error(`${path}: the schema's rows are ${offset} bytes, the file's ${width}`);
  const text = (o) => {
    let end = data + o;
    while (end + 1 < file.length && (file[end] || file[end + 1])) end += 2;
    return file.toString("utf16le", data + o, end);
  };
  return Array.from({ length: rows }, (_, i) =>
    Object.fromEntries(
      columns.map((c) => {
        const p = 4 + i * width + where[c].offset;
        return [c, where[c].type === "string" ? text(Number(file.readBigUInt64LE(p))) : file.readInt32LE(p)];
      }),
    ),
  );
}

/** Of two tables of the same rows (English, the language's), checked by `key`: each English `column` with its
 * translation. */
function pairs(english, local, key, column) {
  if (english.length !== local.length) throw new Error(`${english.length} English rows, ${local.length} translated`);
  return english.map((row, i) => {
    if (row[key] !== local[i][key]) throw new Error(`row ${i}: ${row[key]} is ${local[i][key]} translated`);
    return [row, local[i][column]];
  });
}

/** ClientStrings' magic names' formats in `dir` of `loader`. */
async function formats(loader, poe, dir) {
  const rows = await table(loader, poe, `${dir}/ClientStrings`, ["Id", "Text"]);
  return FORMATS.map((id) => [id, rows.find((r) => r.Id === id)?.Text]).filter(([, t]) => t);
}

// The first column (the English), the second and the third of a CSV file's rows, its quoted fields over lines too.
function rows(text) {
  const out = [];
  let row = [], field = "", quoted = false;
  for (let i = 0; i < text.length; i++) {
    const c = text[i];
    if (quoted) {
      if (c === '"' && text[i + 1] === '"') (field += '"'), i++;
      else if (c === '"') quoted = false;
      else field += c;
    } else if (c === '"') quoted = true;
    else if (c === ",") row.push(field), (field = "");
    else if (c === "\n" || c === "\r") {
      if (c === "\r" && text[i + 1] === "\n") i++;
      row.push(field), out.push(row), (row = []), (field = "");
    } else field += c;
  }
  if (field || row.length) row.push(field), out.push(row);
  return out.filter((r) => r.length > 1 && r[1].trim()).map(([en, zh, kind]) => [en.replace(/^\uFEFF/, "").trim(), zh.trim(), kind?.trim()]);
}

/** The words the dictionary has of `language` but this file's, by their English: its CSV files, then
 * tencent/game.csv, as it reads them. */
function known(language) {
  const dir = join(TRS, language);
  const out = new Map();
  const files = readdirSync(dir).filter((n) => n.toLowerCase().endsWith(".csv") && n !== OUT).sort().map((n) => join(dir, n));
  if (existsSync(join(dir, "tencent", "game.csv"))) files.push(join(dir, "tencent", "game.csv"));
  for (const file of files) for (const [en, zh] of rows(readFileSync(file, "utf8"))) if (!out.has(en)) out.set(en, zh);
  return out;
}

/** The affixes' names of items (English, translation, `prefix` or `suffix`), the translation the game gives most of
 * an English name's mods. `translate` gives a mod's translation by its row. */
function affixes(mods, translate) {
  const counts = new Map();
  mods.forEach((mod, i) => {
    const kind = mod.GenerationType === PREFIX ? "prefix" : mod.GenerationType === SUFFIX ? "suffix" : null;
    const en = mod.Name.trim();
    const zh = translate(i)?.trim();
    if (!kind || mod.Domain === MONSTER || !en || !zh || en.startsWith("[DNT]")) return;
    const key = `${kind}\u0000${en}`;
    const by = counts.get(key) ?? new Map();
    by.set(zh, (by.get(zh) ?? 0) + 1);
    counts.set(key, by);
  });
  return [...counts].map(([key, by]) => {
    const [kind, en] = key.split("\u0000");
    return [en, [...by].sort((a, b) => b[1] - a[1])[0][0], kind];
  });
}

const quote = (s) => `"${s.replaceAll('"', '""')}"`;
function write(language, list) {
  const order = { format: 0, prefix: 1, suffix: 2, base: 3 };
  list.sort((a, b) => order[a[2]] - order[b[2]] || (a[0] < b[0] ? -1 : a[0] > b[0] ? 1 : 0));
  writeFileSync(join(TRS, language, OUT), list.map((r) => r.map(quote).join(",")).join("\n") + "\n");
  const count = (k) => list.filter((r) => r[2] === k).length;
  console.log(`${language}: ${count("prefix")} prefixes, ${count("suffix")} suffixes, ${count("format")} formats, ${count("base")} bases`);
}

const MOD_COLUMNS = ["Id", "Name", "GenerationType", "Domain"];
const englishMods = await table(official, 1, "Data/Mods", MOD_COLUMNS);
const englishBases = await table(official, 1, "Data/BaseItemTypes", ["Id", "Name"]);
console.log(`Path of Exile ${version}: ${englishMods.length} mods, ${englishBases.length} bases`);

for (const [language, folder] of Object.entries(OFFICIAL)) {
  const dict = known(language);
  const mods = pairs(englishMods, await table(official, 1, `Data/${folder}/Mods`, ["Id", "Name"]), "Id", "Name");
  const list = affixes(englishMods, (i) => mods[i][1]);
  for (const [id, text] of await formats(official, 1, `Data/${folder}`)) list.push([id, text, "format"]);
  const bases = pairs(englishBases, await table(official, 1, `Data/${folder}/BaseItemTypes`, ["Id", "Name"]), "Id", "Name");
  const seen = new Set();
  for (const [row, zh] of bases) {
    const en = row.Name.trim();
    if (!ITEM_FOLDERS.has(row.Id.split("/")[2]?.toLowerCase())) continue;
    if (!en || !zh?.trim() || en === zh.trim() || en.startsWith("[DNT]") || dict.has(en) || seen.has(en)) continue;
    seen.add(en);
    list.push([en, zh.trim(), "base"]);
  }
  write(language, list);
}

// zh-rCN: the affixes the dictionary words, then Path of Exile 2's the Tencent client words (its Mods in English and
// Simplified Chinese, row for row: a flask's "of the Sylvan", a charm's "of the Plentiful"), Tencent's formats.
{
  const language = "zh-rCN";
  const dict = known(language);
  const list = affixes(englishMods, (i) => dict.get(englishMods[i].Name.trim()));
  let found;
  if (tencentPoe2) {
    const tencent = await FileLoader.create({ fetchFile: (name) => readFileSync(join(tencentPoe2, "Bundles2", name)) });
    // Tencent's Mods are wider than the schema's: its columns read are checked, each row's Id the same in both
    // languages (pairs) and its kinds those of an affix
    const poe2Mods = await table(tencent, 2, "Data/Balance/Mods", MOD_COLUMNS, true);
    const poe2Zh = pairs(poe2Mods, await table(tencent, 2, "Data/Balance/Simplified Chinese/Mods", ["Id", "Name"], true), "Id", "Name");
    const kinds = new Set(poe2Mods.map((m) => m.GenerationType));
    if (![...kinds].every((k) => k >= 0 && k < 64) || !poe2Mods.some((m) => m.Name === "of the Sylvan" && m.GenerationType === SUFFIX))
      throw new Error(`Tencent's Mods: the columns read are not the schema's (kinds ${[...kinds].slice(0, 10)})`);
    const have = new Set(list.map(([en, , kind]) => `${kind}\u0000${en}`));
    let added = 0;
    for (const row of affixes(poe2Mods, (i) => poe2Zh[i][1])) {
      if (have.has(`${row[2]}\u0000${row[0]}`) || row[0] === row[1]) continue;
      list.push(row);
      added++;
    }
    console.log(`${language}: ${added} affixes of Path of Exile 2 from Tencent's client`);
    found = await formats(tencent, 2, "Data/Balance/Simplified Chinese");
  } else {
    const file = join(TRS, language, OUT);
    found = existsSync(file) ? rows(readFileSync(file, "utf8")).filter((r) => r[2] === "format").map(([en, zh]) => [en, zh]) : [];
    if (!found.length) console.warn(`${language}: no formats; give Tencent's Path of Exile 2 folder to read them`);
  }
  for (const [id, text] of found) list.push([id, text, "format"]);
  write(language, list);
}
