// Writes src/leveling/data/labyrinth.json: the Labyrinth's areas of Path of Exile 1 (the Aspirants' Plaza and the
// rooms of each difficulty) by the id the game's log names them with (`Generating level 68 area
// "3_Labyrinth_OH_branch_door"`), each with its name in English (the name poelab's compass gives a room) and in
// Tencent's Simplified Chinese. From Tencent's client (流放之路), which has the English and the Simplified Chinese of
// WorldAreas; read with pathofexile-dat (its bundles, MIT), which Bun installs on its own.
// Run again when a league changes the Labyrinth:
//   bun scripts/leveling-labyrinth.mjs "C:/Games/腾讯游戏/流放之路"
import { mkdirSync, writeFileSync } from "fs";
import { readFile } from "fs/promises";
import { join } from "path";
import { FileLoader } from "pathofexile-dat/bundles.js";

const SCHEMA = "https://github.com/poe-tool-dev/dat-schema/releases/download/latest/schema.min.json";
const OUT = new URL("../src/leveling/data/", import.meta.url);

const client = process.argv[2];
if (!client) {
  console.error('usage: bun scripts/leveling-labyrinth.mjs "<流放之路 folder>"');
  process.exit(2);
}

const SIZE = { bool: 1, u8: 1, u16: 2, i16: 2, u32: 4, i32: 4, f32: 4, enumrow: 4, string: 8, row: 8, foreignrow: 16, u64: 8, i64: 8 };

/** The `columns` (strings) of Path of Exile 1's `name` in `dir` of the client `loader`, by row. Strings are read to
 * their first NUL: Tencent's Chinese end in two bytes, not the four pathofexile-dat's reader waits for. */
async function table(loader, schema, dir, name, columns) {
  const file = Buffer.from(await loader.getFileContents(`${dir}/${name}.datc64`));
  const rows = file.readUInt32LE(0);
  const data = file.indexOf(Buffer.from("bbbbbbbbbbbbbbbb", "hex"), 4);
  const width = (data - 4) / rows;
  const spec = schema.tables.find((t) => t.name === name && t.validFor & 1);
  const at = {};
  let offset = 0;
  for (const c of spec.columns) {
    if (columns.includes(c.name)) at[c.name] = offset;
    offset += c.array ? 16 : SIZE[c.type];
  }
  if (offset !== width) throw new Error(`${name}: the schema's rows are ${offset} bytes, the file's ${width}`);
  const text = (o) => {
    let end = data + o;
    while (end + 1 < file.length && (file[end] || file[end + 1])) end += 2;
    return file.toString("utf16le", data + o, end).trim();
  };
  return Array.from({ length: rows }, (_, i) => Object.fromEntries(columns.map((c) => [c, text(Number(file.readBigUInt64LE(4 + i * width + at[c])))])));
}

const schema = await (await fetch(SCHEMA)).json();
const loader = await FileLoader.create({ fetchFile: (name) => readFile(join(client, "Bundles2", name)) });
const [english, chinese] = await Promise.all([table(loader, schema, "Data", "WorldAreas", ["Id", "Name"]), table(loader, schema, "Data/Simplified Chinese", "WorldAreas", ["Id", "Name"])]);
if (english.length !== chinese.length) throw new Error(`WorldAreas: ${english.length} English rows, ${chinese.length} Chinese`);

// The plaza, and the rooms of the four difficulties (not the trials of the maps, EndGame_Labyrinth_trials_…, nor the
// plaza of the campaign's first visit, 1_Labyrinth_AirlockClean).
const LAB = /^(Labyrinth_Airlock|(1|2|3|EndGame)_Labyrinth_(?!trials_|AirlockClean).+)$/;
const areas = {};
for (const [i, row] of english.entries()) {
  if (!LAB.test(row.Id)) continue;
  if (chinese[i].Id !== row.Id) throw new Error(`WorldAreas row ${i}: ${row.Id} is ${chinese[i].Id} in Chinese`);
  // the plaza's Chinese name has the client's advice after it, in brackets: "试炼者广场（难度较大，…）"
  areas[row.Id] = { en: row.Name, "zh-rCN": chinese[i].Name.replace(/（[^）]*）$/, "") };
}
const rooms = Object.keys(areas).length;
if (rooms < 100) throw new Error(`only ${rooms} Labyrinth areas`);

mkdirSync(OUT, { recursive: true });
writeFileSync(new URL("labyrinth.json", OUT), JSON.stringify({ areas }));
console.log(`labyrinth.json: ${rooms} areas`);
