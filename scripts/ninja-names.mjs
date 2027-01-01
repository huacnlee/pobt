// Writes src/editor/ninja/data/names-zh-CN.ts: the classes, ascendancies and leagues of each game in Tencent's
// Simplified Chinese, for the build list's Popular (poe.ninja's statistics name them in English). One file per game,
// not the dictionary: the games word some alike in English apart ("Assassin" 刺客大师 and 刺客, "Standard" 标准 and
// 永久), and the dictionary is both games'. Read from Tencent's clients, which have both languages row for row:
// Characters, Ascendancy and LeagueNames, in Data (Path of Exile; Data/Simplified Chinese) and Data/Balance (Path of
// Exile 2; Data/Balance/Simplified Chinese), with pathofexile-dat (its bundles, MIT), which Bun installs on its own.
// Run again when a league comes out, with the clients updated:
//   bun scripts/ninja-names.mjs "C:/Games/腾讯游戏/流放之路" "C:/WeGameApps/WeGameApps/rail_apps/流放之路：降临(2002052)"
import { mkdirSync, writeFileSync } from "fs";
import { readFile } from "fs/promises";
import { join } from "path";
import { FileLoader } from "pathofexile-dat/bundles.js";

const SCHEMA = "https://github.com/poe-tool-dev/dat-schema/releases/download/latest/schema.min.json";
const OUT = new URL("../src/editor/ninja/data/names-zh-CN.ts", import.meta.url);
const HEAD = `// The classes, ascendancies and leagues of each game in Tencent's Simplified Chinese: made by scripts/ninja-names.mjs.
// A module, not JSON: nshs 0.0.2 stops compiling at a JSON file whose text is not ASCII.
type Words = { classes: Record<string, string>; leagues: Record<string, string> };

const names: Record<"poe1" | "poe2", Words> = `;
// A column's size in a row of a .datc64.
const SIZE = { bool: 1, u16: 2, i16: 2, u32: 4, i32: 4, f32: 4, enumrow: 4, string: 8, row: 8, foreignrow: 16 };

const [poe1, poe2] = process.argv.slice(2);
if (!poe1 || !poe2) {
  console.error('usage: bun scripts/ninja-names.mjs "<流放之路 folder>" "<流放之路：降临 folder>"');
  process.exit(2);
}

const res = await fetch(SCHEMA);
if (!res.ok) throw new Error(`${SCHEMA}: HTTP ${res.status}`);
const schema = await res.json();

/** A Tencent client's tables: `pairs` gives a table's English → Chinese of a string column, rows checked to be the
 * same by their `Id`. `valid`: the schema's bit of the game (1, 2); `data`, its tables' folder. */
async function client(dir, valid, data) {
  const loader = await FileLoader.create({ fetchFile: (name) => readFile(join(dir, "Bundles2", name)) });
  // The `columns` of `table` in `folder`, by row. Strings are read to their first NUL: Tencent's Chinese end in two
  // bytes, not the four pathofexile-dat's reader waits for.
  const table = async (folder, name, columns) => {
    const file = Buffer.from(await loader.getFileContents(`${folder}/${name}.datc64`));
    const rows = file.readUInt32LE(0);
    const start = file.indexOf(Buffer.from("bbbbbbbbbbbbbbbb", "hex"), 4);
    const width = (start - 4) / rows;
    const spec = schema.tables.find((t) => t.name === name && t.validFor & valid);
    const at = {};
    let offset = 0;
    for (const c of spec.columns) {
      if (columns.includes(c.name)) at[c.name] = offset;
      offset += c.array ? 16 : SIZE[c.type];
    }
    const text = (o) => {
      let end = start + o;
      while (end + 1 < file.length && (file[end] || file[end + 1])) end += 2;
      return file.toString("utf16le", start + o, end);
    };
    return Array.from({ length: rows }, (_, i) => Object.fromEntries(columns.map((c) => [c, text(Number(file.readBigUInt64LE(4 + i * width + at[c])))])));
  };
  return async (name, column) => {
    const [en, zh] = await Promise.all([table(data, name, ["Id", column]), table(`${data}/Simplified Chinese`, name, ["Id", column])]);
    if (en.length !== zh.length) throw new Error(`${name}: ${en.length} English rows, ${zh.length} Chinese`);
    const out = {};
    en.forEach((row, i) => {
      if (row.Id !== zh[i].Id) throw new Error(`${name} row ${i}: ${row.Id} is ${zh[i].Id} in Chinese`);
      // "[DNT]": the game's own placeholders ("do not translate")
      if (row[column] && zh[i][column] && !row[column].startsWith("[DNT")) out[row[column].trim()] = zh[i][column].trim();
    });
    return out;
  };
}

/** A game's classes (and ascendancies) and leagues. */
async function names(dir, valid, data) {
  const pairs = await client(dir, valid, data);
  return {
    classes: { ...(await pairs("Characters", "Name")), ...(await pairs("Ascendancy", "Name")) },
    // a league's name, and its short name ("Conquerors"), as the game words them
    leagues: { ...(await pairs("LeagueNames", "Name2")), ...(await pairs("LeagueNames", "Name1")) },
  };
}

const out = { poe1: await names(poe1, 1, "Data"), poe2: await names(poe2, 2, "Data/Balance") };
mkdirSync(new URL(".", OUT), { recursive: true });
writeFileSync(OUT, `${HEAD}${JSON.stringify(out, null, 2)};\n\nexport default names;\n`);
for (const [game, n] of Object.entries(out)) console.log(`${game}: ${Object.keys(n.classes).length} classes, ${Object.keys(n.leagues).length} leagues`);
