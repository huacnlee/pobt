// Path of Exile 2's own tables, for the scripts that read them (leveling-data.mjs, leveling-bosses.mjs): the official
// client's files from Grinding Gear Games' patch servers, Tencent's from its folder; with pathofexile-dat (its bundles,
// MIT), which Bun installs on its own.
import { existsSync, mkdirSync, readFileSync, writeFileSync } from "fs";
import { readFile } from "fs/promises";
import { tmpdir } from "os";
import { join } from "path";
import { FileLoader } from "pathofexile-dat/bundles.js";

const VERSIONS = "https://poe-versions.obsoleet.org";
const UA = "Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/120.0 Safari/537.36";
/** What the tables' columns are. */
export const SCHEMA = "https://github.com/poe-tool-dev/dat-schema/releases/download/latest/schema.min.json";

/** Tencent's client's files, from the folder it is installed in. */
export const tencent = (folder) => FileLoader.create({ fetchFile: (name) => readFile(join(folder, "Bundles2", name)) });

const SIZE = { bool: 1, u8: 1, u16: 2, i16: 2, u32: 4, i32: 4, f32: 4, enumrow: 4, string: 8, row: 8, foreignrow: 16, u64: 8, i64: 8 };

/** The `columns` of Path of Exile 2's `name` in `language` ("" for English) of the client `loader`, by row: a key to
 * another table's row is its number (null: none), a list an array. Strings are read to their first NUL: Tencent's
 * Chinese end in two bytes, not the four pathofexile-dat's reader waits for. */
export async function table(loader, schema, language, name, columns) {
  const file = Buffer.from(await loader.getFileContents(`Data/Balance/${language ? `${language}/` : ""}${name}.datc64`));
  const rows = file.readUInt32LE(0);
  const data = file.indexOf(Buffer.from("bbbbbbbbbbbbbbbb", "hex"), 4);
  const width = (data - 4) / rows;
  const spec = schema.tables.find((t) => t.name === name && t.validFor & 2);
  const at = {};
  let offset = 0;
  for (const c of spec.columns) {
    if (columns.includes(c.name)) at[c.name] = { offset, type: c.type, array: c.array };
    offset += c.array ? 16 : SIZE[c.type];
  }
  // columns the schema does not know yet are at the end
  if (offset > width) throw new Error(`${name}: the schema's rows are ${offset} bytes, the file's ${width}`);
  const text = (o) => {
    let end = data + o;
    while (end + 1 < file.length && (file[end] || file[end + 1])) end += 2;
    return file.toString("utf16le", data + o, end).trim();
  };
  const value = (type, p) => {
    if (type === "string") return text(Number(file.readBigUInt64LE(p)));
    if (type === "bool") return file[p] !== 0;
    if (type !== "row" && type !== "foreignrow") return file.readInt32LE(p);
    const key = file.readBigUInt64LE(p);
    return key === 0xfefefefefefefefen ? null : Number(key);
  };
  return Array.from({ length: rows }, (_, i) =>
    Object.fromEntries(
      columns.map((c) => {
        const { offset, type, array } = at[c];
        const p = 4 + i * width + offset;
        if (!array) return [c, value(type, p)];
        const from = data + Number(file.readBigUInt64LE(p + 8));
        return [c, Array.from({ length: Number(file.readBigUInt64LE(p)) }, (_, k) => value(type, from + k * SIZE[type]))];
      }),
    ),
  );
}

/** The official client's files, from the patch servers, kept in the system's temp folder. */
export async function official() {
  const version = (await (await fetch(VERSIONS, { headers: { "user-agent": UA } })).json()).poe2;
  const cache = join(tmpdir(), "pobt-cdn", version);
  mkdirSync(cache, { recursive: true });
  console.log(`Path of Exile 2 ${version}`);
  return FileLoader.create({
    fetchFile: async (name) => {
      const file = join(cache, name.replaceAll("/", "_"));
      if (existsSync(file)) return readFileSync(file);
      const res = await fetch(`https://patch-poe2.poecdn.com/${version}/Bundles2/${name}`);
      if (!res.ok) throw new Error(`${name}: HTTP ${res.status}`);
      const bytes = Buffer.from(await res.arrayBuffer());
      writeFileSync(file, bytes);
      return bytes;
    },
  });
}
