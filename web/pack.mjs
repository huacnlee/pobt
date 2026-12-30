// What the page downloads of Path of Building, from an install of it (POB_DIR, POB2_DIR: what the app installs), into
// <out>/:
//
//   bun web/pack.mjs <out> [poe1] [poe2]      (`code`: neither game, only what is POBT's own)
//
//   engine.wasm, words.wasm, *.mjs   the engine (web/engine/build.sh), the dictionary (web/words), what runs them
//   lua.json                         the app's Lua (ext/pobt-native/src)
//   samples/<game>.json              the sample builds (web/samples.json), as build codes
//   trs/<language>.z                 a language's dictionary: its files' names and sizes as JSON, a line, their text
//   <game>/index.json, core.z        POB's files read as it starts and opens a build, in one download
//   <game>/files/                    its others, each downloaded when POB opens it
//   <game>/art/, art.z               the pictures of the passive trees (all, or the `ART_TREES` newest) and their index
//   <game>/names.z                   where the pictures of items and gems are (RePoE's lists, as art.rs reads them)
//   LICENSE-*                        POB's and its libraries' notices, and Lua's and zlib's, which go with every copy
//
// `ART` is the folder the exporter of the pictures works in (ext/pobt-native/examples/web_art.rs, built first).
import { execFileSync } from "node:child_process";
import { createHash } from "node:crypto";
import { copyFileSync, existsSync, mkdirSync, readdirSync, readFileSync, statSync, writeFileSync } from "node:fs";
import { createRequire } from "node:module";
import { join, resolve } from "node:path";
import { fileURLToPath } from "node:url";
import { deflateSync } from "node:zlib";
import { Engine, Files } from "./engine/engine.mjs";
import { folder, sources } from "./engine/node.mjs";

const here = fileURLToPath(new URL(".", import.meta.url));
const root = resolve(here, "..");
const [out, ...asked] = process.argv.slice(2);
if (!out) throw new Error("usage: bun web/pack.mjs <out> [poe1] [poe2]");
const DIRS = { poe1: process.env.POB_DIR, poe2: process.env.POB2_DIR };
const games = asked.length ? asked.filter((g) => g !== "code") : Object.keys(DIRS);
const art = process.env.ART ?? join(root, "target/web-art");
const PICTURE = /\.(png|jpe?g|webp|dds\.zst|dds)$/i;
/** A language's dictionary, and what else is read with it. */
const LANGUAGES = ["zh-rCN", "zh-rTW", "ko-KR"];

/** The notices of what engine.wasm is built with (web/engine/licenses). */
const NOTICES = ["Lua", "zlib"];

const put = (to, data) => {
  mkdirSync(resolve(out, to, ".."), { recursive: true });
  writeFileSync(join(out, to), data);
  return data.length;
};
const packed = (to, data) => put(to, deflateSync(data, { level: 9 }));
const short = (data) => createHash("sha256").update(data).digest("hex").slice(0, 16);
const MB = (n) => `${(n / 1e6).toFixed(1)} MB`;

const wasm = join(root, "target/web-engine/engine.wasm");
put("engine.wasm", readFileSync(wasm));
for (const name of NOTICES) copyFileSync(join(here, `engine/licenses/${name}.txt`), join(out, `LICENSE-${name}.txt`));
put("words.wasm", readFileSync(join(here, "words/target/wasm32-unknown-unknown/release/pobt_words.wasm")));
for (const f of ["engine/engine.mjs", "engine/worker.mjs", "words/words.mjs"]) put(f.split("/")[1], readFileSync(join(here, f)));
put("lua.json", JSON.stringify(sources()));

// the sample builds (web/samples.json), of the golden builds: public ones, without whose account and character they are,
// and with the tree as a new build shows it, not where and at what its player last looked
const CORPUS = join(root, "ext/pobt-native/tests/golden/corpus");
for (const [game, list] of Object.entries(JSON.parse(readFileSync(join(here, "samples.json"), "utf8")))) {
  const from = JSON.parse(readFileSync(join(CORPUS, game, "sources.json"), "utf8"));
  const samples = list.map(({ id, ascendancy, skill }) => {
    const xml = readFileSync(join(CORPUS, game, `${id}.xml`), "utf8").replace(/\s(?:last)?(?:Account|Character)Hash="[^"]*"/gi, "").replace(/<TreeView [^>]*\/>/, "");
    const source = /https:\/\/[^\s,]+/.exec(from[id])[0];
    return { id, ascendancy, skill, level: +/<Build [^>]*\blevel="(\d+)"/.exec(xml)[1], source, code: deflateSync(xml, { level: 9 }).toString("base64url") };
  });
  put(`samples/${game}.json`, JSON.stringify(samples));
}

for (const lang of LANGUAGES) {
  const list = [];
  const walk = (d) => {
    for (const e of readdirSync(join(root, "trs", d), { withFileTypes: true })) {
      if (e.isDirectory()) walk(`${d}/${e.name}`);
      else if (e.name.endsWith(".csv")) list.push([`${d}/${e.name}`, readFileSync(join(root, "trs", d, e.name))]);
    }
  };
  walk(lang);
  const head = Buffer.from(`${JSON.stringify(list.map(([p, b]) => [p, b.length]))}\n`);
  console.log(`${lang}: ${list.length} files, ${MB(packed(`trs/${lang}.z`, Buffer.concat([head, ...list.map(([, b]) => b)])))}`);
}

/** The passive trees of `dir`, the newest first: "3_30", not its variants ("3_30_ruthless"). */
const trees = (dir) =>
  readdirSync(join(dir, "TreeData")).filter((v) => /^\d+_\d+$/.test(v))
    .sort((a, b) => b.split("_")[0] - a.split("_")[0] || b.split("_")[1] - a.split("_")[1]);

/** The files POB reads to start and to open a build, found by doing it. */
function core(game, dir, files) {
  const read = files.read.bind(files);
  const seen = new Map();
  files.read = (path) => {
    const p = Files.whole(path);
    if (PICTURE.test(p)) return files.files.has(p) ? new Uint8Array() : undefined;
    const data = read(p);
    if (data && !seen.has(p)) seen.set(p, data);
    return data;
  };
  const engine = new Engine(new WebAssembly.Module(readFileSync(wasm)), files);
  const init = JSON.parse(engine.boot(sources()));
  if (init.err) throw new Error(init.err);
  const corpus = join(root, "ext/pobt-native/tests/golden/corpus", game);
  const build = readdirSync(corpus).find((f) => f.endsWith(".xml"));
  const r = JSON.parse(engine.request("open", JSON.stringify({ xml: readFileSync(join(corpus, build), "utf8"), name: "pack" })));
  if (r.err) throw new Error(r.err);
  const newest = `/pob/TreeData/${trees(dir)[0]}/`;
  const other = (p) => /^\/pob\/TreeData\/\d+_\d+/.test(p) && !p.startsWith(newest);
  return { version: init.ok.version, core: [...seen].filter(([p]) => p.startsWith("/pob/") && !other(p)).sort(([a], [b]) => (a < b ? -1 : 1)) };
}

async function pictures(game, dir) {
  // a build is of any version POB knows, its variants' too ("3_30_ruthless"), whose pictures are mostly the same
  const newest = trees(dir).slice(0, Number(process.env.ART_TREES ?? 1000));
  const list = readdirSync(join(dir, "TreeData")).filter((v) => newest.some((n) => v === n || v.startsWith(`${n}_`)));
  const cache = join(art, "cache");
  mkdirSync(cache, { recursive: true });
  const exe = ["web_art.exe", "web_art"].map((n) => join(root, "ext/pobt-native/target/release/examples", n)).find(existsSync);
  if (!exe) throw new Error("build it first: cargo build --release --example web_art (in ext/pobt-native)");
  const json = join(art, `${game}.json`);
  execFileSync(exe, [dir, json, ...list], { env: { ...process.env, LOCALAPPDATA: cache, XDG_CACHE_HOME: cache, HOME: cache }, stdio: ["ignore", "inherit", "ignore"] });
  const { files, pages } = JSON.parse(readFileSync(json, "utf8"));
  const sharp = createRequire(join(process.env.WEBSITE ?? join(root, "website"), "package.json"))("sharp");
  // a picture by what is in it: the trees share most of theirs
  const names = new Map();
  let size = 0;
  const all = [...new Set([...Object.values(files).flatMap((f) => (f.atlas ? f.atlas.pages.map((p) => p.uri) : [f.uri])), ...Object.values(pages).flat()])];
  let next = 0;
  await Promise.all(Array.from({ length: 6 }, async () => {
    while (next < all.length) {
      const uri = all[next++];
      const from = readFileSync(uri);
      const name = `${short(from)}.webp`;
      names.set(uri, name);
      const to = join(out, game, "art", name);
      if (!existsSync(to)) {
        mkdirSync(join(out, game, "art"), { recursive: true });
        // what POB ships compressed already stays as it is where that is the smaller
        const { width, height } = await sharp(from, { limitInputPixels: false }).metadata();
        const small = width * height < 64 * 64;
        const data = await sharp(from).webp(small ? { lossless: true } : { quality: 88, alphaQuality: 95, effort: 4 }).toBuffer();
        writeFileSync(to, data);
      }
      size += statSync(to).size;
    }
  }));
  const q = (s) => JSON.stringify(s).replaceAll("\\\\", "\\");
  const lua = [
    "return{files={",
    ...Object.entries(files).map(([path, f]) => {
      const atlas = f.atlas && JSON.stringify({ ...f.atlas, pages: f.atlas.pages.map((p) => ({ ...p, uri: names.get(p.uri) })) });
      const page = names.get(f.uri) ?? names.get(f.atlas.pages[0].uri);
      return `[${q(path)}]={w=${f.w},h=${f.h},layers=${f.layers},page=${q(page)}${atlas ? `,atlas=[==[${atlas}]==]` : ""}},`;
    }),
    "},pages={",
    ...Object.entries(pages).filter(([, s]) => s.length).map(([uri, s]) => `[${q(names.get(uri))}]={${s.map((u) => q(names.get(u))).join(",")}},`),
    "}}",
  ].join("\n");
  packed(`${game}/art.z`, Buffer.from(lua));
  return `${list.length} trees: ${all.length} pictures, ${MB(size)}`;
}

/** The art of items and gems by their names (art.rs `build`), from RePoE's lists: `NAMES`, a folder of them as the app's
 * cache keeps them (<game>-base_items.json), else downloaded. */
async function artNames(game) {
  const list = async (name) => {
    const own = process.env.NAMES && join(process.env.NAMES, `${game}-${name}.json`);
    if (own) return JSON.parse(readFileSync(own, "utf8"));
    const r = await fetch(`https://repoe-fork.github.io/${game === "poe2" ? "poe2/" : ""}${name}.json`);
    if (!r.ok) throw new Error(`${name}: ${r.status}`);
    return r.json();
  };
  const artOf = (v) => v.visual_identity?.dds_file?.replace(/\.dds$/, "");
  const [ids, bases, uniques] = [{}, {}, {}];
  for (const [id, b] of Object.entries(await list("base_items"))) {
    const a = artOf(b);
    if (!a) continue;
    if (/\/Gems?\//.test(id)) ids[id] = a;
    if (b.name) bases[b.name] ??= a;
  }
  for (const u of Object.values(await list("uniques"))) if (artOf(u) && u.name && !u.is_alternate_art) uniques[u.name] ??= artOf(u);
  return packed(`${game}/names.z`, Buffer.from(JSON.stringify({ ids, bases, uniques })));
}

for (const game of games) {
  const dir = DIRS[game];
  if (!dir) throw new Error(`no ${game === "poe1" ? "POB_DIR" : "POB2_DIR"}`);
  const files = folder(dir);
  const all = new Map(files.files);
  const made = core(game, dir, files);
  const own = new Set(made.core.map(([p]) => p));
  // where the builds of the sites POB knows are read from ("pobb.in/pob/%1"): the page asks to reach them
  const sites = [...readFileSync(join(dir, "Modules/BuildSiteTools.lua"), "utf8").matchAll(/downloadURL = "([^/"]+)\//g)].map((m) => m[1].replaceAll("%", ""));
  const index = { version: made.version, sites, core: made.core.map(([p, d]) => [p, d.length]), files: [], pictures: [] };
  let others = 0;
  for (const [path, f] of all) {
    if (PICTURE.test(path)) index.pictures.push(path);
    // the trees as JSON are for others: POB reads its Lua
    else if (!own.has(path) && !/\/TreeData\/.*\.json$/.test(path)) {
      const data = f.data();
      const name = `${short(data)}.z`;
      others += packed(`${game}/files/${name}`, data);
      index.files.push([path, data.length, name]);
    }
  }
  const size = packed(`${game}/core.z`, Buffer.concat(made.core.map(([, d]) => d)));
  put(`${game}/index.json`, JSON.stringify(index));
  console.log(`${game} ${made.version}: ${made.core.length} files to start, ${MB(size)}; ${index.files.length} others, ${MB(others)}`);
  console.log(`  names of pictures: ${MB(await artNames(game))}; art of ${await pictures(game, dir)}`);
  const licence = ["LICENSE.md", "LICENSE", "LICENSE.txt"].map((n) => join(dir, n)).find(existsSync);
  if (!licence) throw new Error(`no licence in ${dir}`);
  copyFileSync(licence, join(out, `LICENSE-${game}-PathOfBuilding.txt`));
}
