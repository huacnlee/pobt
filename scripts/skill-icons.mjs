// The icons of Path of Exile's skills as the game's skill bar has them, for the website's guides: its skill gems are all
// one crystal in three colours, which tells no skill from another (a support gem has a picture of its own, and so has
// every gem of Path of Exile 2). They come from Grinding Gear Games' patch server, as scripts/stash-art.mjs's do; the
// packages install on their own. scripts/guide-pictures.mjs asks for them with all else it makes; on its own, with no
// Path of Building, this puts them in website/public/game in place of the crystals there:
//   bun scripts/skill-icons.mjs
// The patch server's bundles are kept in the cache folder (the system's temp folder by default): --cache <dir>.
import { existsSync, mkdirSync, readFileSync, writeFileSync } from "node:fs";
import { createRequire } from "node:module";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { decodeImage, findLayer, parseDDSHeader } from "dds-ktx-parser";
import { FileLoader } from "pathofexile-dat/bundles.js";

const root = join(import.meta.dir, "..");
const sharp = createRequire(join(root, "website/package.json"))("sharp");
const SIZE = { bool: 1, i32: 4, enumrow: 4, string: 8, row: 8, foreignrow: 16 };

async function get(url) {
  const res = await fetch(url);
  if (!res.ok) throw new Error(`${url}: HTTP ${res.status}`);
  return res;
}

/** The icon of each skill of `names` as a WebP file's bytes and size; one the game has none of ends it with its name. */
export async function skillIcons(names) {
  const at = process.argv.indexOf("--cache");
  const { poe: version } = await (await get("https://poe-versions.obsoleet.org")).json();
  const schema = await (await get("https://github.com/poe-tool-dev/dat-schema/releases/download/latest/schema.min.json")).json();
  const cache = join(at >= 0 ? process.argv[at + 1] : join(tmpdir(), "pobt-cdn"), version);
  mkdirSync(cache, { recursive: true });
  const loader = await FileLoader.create({
    fetchFile: async (name) => {
      const file = join(cache, name.replaceAll("/", "_"));
      if (existsSync(file)) return readFileSync(file);
      const data = Buffer.from(await (await get(`https://patch.poecdn.com/${version}/Bundles2/${name}`)).arrayBuffer());
      writeFileSync(file, data);
      return data;
    },
  });
  // the table of skills: each one's name and its icon's path
  const file = Buffer.from(await loader.getFileContents("Data/ActiveSkills.datc64"));
  const rows = file.readUInt32LE(0);
  const data = file.indexOf(Buffer.from("bbbbbbbbbbbbbbbb", "hex"), 4);
  const { columns } = schema.tables.find((t) => t.name === "ActiveSkills" && t.validFor & 1);
  const place = {};
  let width = 0;
  for (const c of columns) {
    if (c.name) place[c.name] = width;
    width += c.array ? 16 : SIZE[c.type];
  }
  if (width !== (data - 4) / rows) throw new Error(`ActiveSkills: the schema's rows are ${width} bytes, the file's ${(data - 4) / rows}`);
  const text = (row, column) => {
    const from = data + Number(file.readBigUInt64LE(4 + row * width + place[column]));
    let end = from;
    while (end + 1 < file.length && (file[end] || file[end + 1])) end += 2;
    return file.toString("utf16le", from, end);
  };
  const icons = new Map();
  for (let i = 0; i < rows; i++) {
    const [name, icon] = [text(i, "DisplayedName"), text(i, "Icon_DDSFile")];
    // others share a gem's name (a monster's, a skill's parts): the gem's is the one that says so
    if (icon && (file[4 + i * width + place.IsGem] || !icons.has(name))) icons.set(name, icon);
  }
  const out = {};
  for (const name of names) {
    const icon = icons.get(name);
    if (!icon) throw new Error(`the game has no icon of ${name}`);
    const dds = new Uint8Array(await loader.getFileContents(icon));
    const info = parseDDSHeader(dds);
    const rgba = decodeImage(dds, info.format, findLayer(info, 0));
    const image = sharp(Buffer.from(rgba.buffer, rgba.byteOffset, rgba.byteLength), { raw: { width: info.shape.width, height: info.shape.height, channels: 4 } });
    const made = await image.resize({ width: 156, height: 156, fit: "inside", withoutEnlargement: true }).webp({ quality: 86, effort: 6 }).toBuffer({ resolveWithObject: true });
    out[name] = { data: made.data, w: made.info.width, h: made.info.height };
  }
  return out;
}

/** Puts them in place of the crystals: in `dir`, and in `gems`, the manifest's of Path of Exile. */
export async function putSkillIcons(dir, gems, refs) {
  const own = Object.keys(gems).filter((n) => !refs.gems[n].support);
  for (const [name, { data, w, h }] of Object.entries(await skillIcons(own))) {
    writeFileSync(join(dir, gems[name].file), data);
    Object.assign(gems[name], { w, h });
  }
  return own.length;
}

if (import.meta.main) {
  const dir = join(root, "website/public/game");
  const file = join(dir, "manifest.json");
  const manifest = JSON.parse(readFileSync(file, "utf8"));
  const refs = JSON.parse(readFileSync(join(root, "src/leveling/data/builds-ref.json"), "utf8"));
  const had = readFileSync(file, "utf8");
  const n = await putSkillIcons(dir, manifest.poe1.gems, refs.poe1);
  writeFileSync(file, JSON.stringify(manifest, null, 1) + (had.endsWith("\n") ? "\n" : ""));
  console.log(`${n} skills' icons`);
}
