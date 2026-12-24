// Writes trs/zh-rCN/tencent-poe2/client/stats.csv: the mods Tencent's Path of Exile 2 client words otherwise than its
// trade site does ("中毒持续时间延长 #%" on the item, "中毒持续时间提高 #%" on the site), with the site's English, which
// the price check reads an item's lines by beside ../stats.csv (`scripts/tencent-stats.mjs poe2`, run first). The client
// (流放之路：降临) has each mod in every language, a line for a range of its values, in stat_descriptions.csd: the English
// and the Chinese of a range are one mod. It is read with pathofexile-dat (its bundles, MIT), which Bun installs on its
// own; a price patch's marks in it (`[S] `) are left out. Run again when a league comes out, with the client updated:
//   bun scripts/tencent-poe2-mods.mjs "C:/WeGameApps/WeGameApps/rail_apps/流放之路：降临(2002052)"
import { mkdirSync, readFileSync, writeFileSync } from "fs";
import { readFile } from "fs/promises";
import { join } from "path";
import { FileLoader } from "pathofexile-dat/bundles.js";

const SITE = new URL("../trs/zh-rCN/tencent-poe2/stats.csv", import.meta.url);
const OUT = new URL("../trs/zh-rCN/tencent-poe2/client/stats.csv", import.meta.url);

const game = process.argv[2];
if (!game) {
  console.error('usage: bun scripts/tencent-poe2-mods.mjs "<流放之路：降临 folder>"');
  process.exit(2);
}

const loader = await FileLoader.create({ fetchFile: (name) => readFile(join(game, "Bundles2", name)) });
const text = Buffer.from(await loader.getFileContents("data/statdescriptions/stat_descriptions.csd")).toString("utf16le");

/** A line as the item shows it, its values as "#": a patch's mark dropped, `[Poison|中毒]` as its second word. */
const words = (s) =>
  s
    .replace(/^(?:★ )?\[(?:[PS] T\d+|[PS]|T\d+)\] /, "")
    .replace(/\[([^\]|]*)\|([^\]]*)\]/g, "$2")
    .replace(/\[([^\]|]*)\]/g, "$1")
    .replace(/\{\d*(?::[^}]*)?\}/g, "#")
    .replaceAll("\\n", "\n")
    .trim();
/** What two wordings of a mod are the same by. */
const shape = (s) => s.replace(/[+-]#/g, "#").replace(/\s+/g, " ").trim();

// Each description's English and Chinese, by the range of values they are said for.
const pairs = [];
let block = null;
let language = null;
const close = () => {
  const zh = block?.get("Simplified Chinese");
  if (zh) for (const [range, english] of block.get("")) if (zh.has(range)) pairs.push([english, zh.get(range)]);
};
for (const line of text.split(/\r?\n/)) {
  if (/^(?:no_)?description/.test(line)) {
    close();
    block = new Map([["", new Map()]]);
    language = "";
    continue;
  }
  if (!block) continue;
  const lang = /^\s*lang "(.*)"/.exec(line);
  if (lang) {
    language = lang[1];
    block.set(language, new Map());
    continue;
  }
  const said = /^\s*([^"]*?)\s*"((?:[^"\\]|\\.)*)"/.exec(line);
  if (said) block.get(language).set(said[1], words(said[2]));
}
close();

const site = new Map();
for (const m of readFileSync(SITE, "utf8").matchAll(/^"((?:[^"]|"")*)","((?:[^"]|"")*)"\r?$/gm)) {
  const [english, chinese] = [m[1], m[2]].map((s) => s.replaceAll('""', '"').replaceAll("\r\n", "\n"));
  const mod = site.get(shape(english)) ?? { english, chinese: new Set() };
  mod.chinese.add(shape(chinese));
  site.set(shape(english), mod);
}

const rows = new Map();
for (const [english, chinese] of pairs) {
  const mod = site.get(shape(english));
  if (!mod || !/[⺀-鿿]/.test(chinese) || mod.chinese.has(shape(chinese))) continue;
  rows.set(`${mod.english}\t${chinese}`, [mod.english, chinese]);
}
const quote = (s) => `"${s.replaceAll('"', '""')}"`;
mkdirSync(new URL(".", OUT), { recursive: true });
writeFileSync(OUT, [...rows.values()].map((r) => r.map(quote).join(",")).sort().join("\n") + "\n");
console.log(`${rows.size} other wordings of ${site.size} mods, ${pairs.length} lines of the client: ${OUT.pathname}`);
