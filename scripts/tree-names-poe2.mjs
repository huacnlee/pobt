// Writes trs/<language>/tree_poe2.csv: the words of Path of Exile 2's passive tree (its passives' names, stats and
// reminder text, what a multiple-choice passive can become, its classes' and ascendancies' names) as the game's own
// clients word them, for those the language's other files do not have yet: a version's new passives ("Arcane
// Archery", 秘能箭術), as tree-names.mjs does for Path of Exile 1. poe2db (https://poe2db.tw) publishes the tree its
// passive tree page draws in each client's language, in the format of Grinding Gear Games' export: a passive by its
// id, a stat by its place among its passive's.
// Simplified Chinese is Tencent's client's: until Tencent has a version, poe2db gives the English there, and the
// Traditional Chinese is made Simplified instead (scripts/hans.swift, ICU's Hant-Hans transform, on macOS), to be
// replaced by Tencent's words once its client has them. Run again when a version changes the tree (after poe2db has
// it):
//   bun scripts/tree-names-poe2.mjs [version]       (version: poe2db's, "1.0" by default)
import { execFileSync } from "child_process";
import { existsSync, readdirSync, readFileSync, writeFileSync } from "fs";
import { join } from "path";
import { fileURLToPath } from "url";

const UA = "Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/120.0 Safari/537.36";
const VERSION = process.argv[2] ?? "1.0";
const url = (lang) => `https://poe2db.tw/data/passive-skill-tree/${VERSION}/data_${lang}.json`;
// POBT's languages and poe2db's
const LANGUAGES = { "zh-rCN": "cn", "zh-rTW": "tw", "ko-KR": "kr" };
const TRS = fileURLToPath(new URL("../trs/", import.meta.url));
const OUT = "tree_poe2.csv";

async function get(u) {
  const res = await fetch(u, { headers: { "user-agent": UA } });
  if (!res.ok) throw new Error(`${u}: HTTP ${res.status}`);
  return res.json();
}

// The texts of a tree, by where they are: "node 60085 name", "node 60085 stat 0", "class 0 ascendancy x name". The
// game's markup ("[CriticalDamageBonus|Critical Damage Bonus]") as what it shows, as POB has it.
function texts(tree) {
  const out = new Map();
  const put = (key, s) => typeof s === "string" && s.trim() && out.set(key, s.replace(/\[([^\]|]*\|)?([^\]]*)\]/g, "$2"));
  for (const [id, node] of Object.entries(tree.nodes ?? {})) {
    if (!node || typeof node !== "object") continue;
    put(`node ${id} name`, node.name);
    (node.stats ?? []).forEach((s, i) => put(`node ${id} stat ${i}`, s));
    (node.reminderText ?? []).forEach((s, i) => put(`node ${id} reminder ${i}`, s));
  }
  // what a passive becomes: a multiple-choice passive's kinds, a class's own version of a passive
  for (const [id, o] of Object.entries(tree.skillOverrides ?? {})) {
    if (!o || typeof o !== "object") continue;
    put(`override ${id} name`, o.name);
    (o.stats ?? []).forEach((s, i) => put(`override ${id} stat ${i}`, s));
    (o.reminderText ?? []).forEach((s, i) => put(`override ${id} reminder ${i}`, s));
  }
  for (const [i, c] of Object.entries(tree.classes ?? {})) {
    put(`class ${i} name`, c?.name);
    for (const [j, a] of Object.entries(c?.ascendancies ?? {})) {
      put(`class ${i} ascendancy ${a.id ?? j} name`, a.name);
      put(`class ${i} ascendancy ${a.id ?? j} flavour`, a.flavourText);
    }
  }
  (tree.alternate_ascendancies ?? []).forEach((a, j) => put(`bloodline ${a.id ?? j} name`, a?.name));
  return out;
}

// The first column (the English) and the second of a CSV file's rows, its quoted fields over lines too.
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
  return out.filter((r) => r.length > 1 && r[1].trim()).map(([en, zh]) => [en.replace(/^﻿/, "").trim(), zh.trim()]);
}

// A text as the dictionary's templates match it (translate.rs `template_key`): its numbers, `{0}` and `#` alike.
const shape = (s) => s.replace(/\{\d+\}|#|\d+(?:\.\d+)?/g, "#");

// The words the dictionary has of `language` but this file: its CSV files and those of its game folders.
function known(language) {
  const dir = join(TRS, language);
  const exact = new Map();
  const shapes = new Set();
  const files = readdirSync(dir).filter((n) => n.toLowerCase().endsWith(".csv") && n !== OUT).sort().map((n) => join(dir, n));
  for (const sub of ["tencent", "tencent-poe2"]) {
    if (existsSync(join(dir, sub))) for (const n of readdirSync(join(dir, sub)).filter((n) => n.endsWith(".csv"))) files.push(join(dir, sub, n));
  }
  for (const file of files) {
    for (const [en, zh] of rows(readFileSync(file, "utf8"))) {
      if (!exact.has(en)) exact.set(en, zh);
      shapes.add(shape(en)).add(shape(en).toLowerCase());
    }
  }
  return { exact, has: (en) => exact.has(en) || shapes.has(shape(en)) || shapes.has(shape(en).toLowerCase()) };
}
const zip = (a, b) => (a.length === b.length ? a.map((x, i) => [x, b[i]]) : []);

// `local`'s texts made Simplified, line for line (scripts/hans.swift).
function simplified(local) {
  const keys = [...local.keys()];
  const joined = keys.map((k) => local.get(k).replaceAll("\n", "\u2028")).join("\n");
  const out = execFileSync("swift", [fileURLToPath(new URL("hans.swift", import.meta.url))], { input: joined, encoding: "utf8", maxBuffer: 1 << 28 }).split("\n");
  if (out.length !== keys.length) throw new Error(`hans.swift gave ${out.length} lines of ${keys.length}`);
  return new Map(keys.map((k, i) => [k, out[i].replaceAll("\u2028", "\n")]));
}

const english = texts(await get(url("us")));
const trees = {};
for (const [language, lang] of Object.entries(LANGUAGES)) {
  let local;
  try {
    local = trees[lang] = texts(await get(url(lang)));
  } catch (e) {
    console.warn(`${language}: ${e.message}; left as it is`);
    continue;
  }
  let fromTraditional = false;
  if (lang === "cn" && [...english].filter(([k, e]) => local.get(k) === e).length > english.size / 2) {
    try {
      local = simplified(trees.tw ?? (trees.tw = texts(await get(url("tw")))));
      fromTraditional = true;
    } catch (e) {
      console.warn(`${language}: poe2db's tree is in English (Tencent's client has no ${VERSION} yet), and ${e.message}; left as it is`);
      continue;
    }
  }
  const dict = known(language);
  const out = new Map();
  let same = 0;
  let differ = 0;
  const add = (e, z) => {
    e = e.trim();
    z = z.trim();
    if (!e || !z) return;
    if (e === z) {
      same++;
      return;
    }
    if (dict.has(e)) {
      const had = dict.exact.get(e);
      if (had !== undefined && had !== z) differ++;
      return;
    }
    if (!out.has(e)) out.set(e, z);
  };
  for (const [key, e] of english) {
    const z = local.get(key);
    if (z === undefined) continue;
    add(e, z);
    if (e.includes("\n")) for (const [a, b] of zip(e.split("\n"), z.split("\n"))) add(a, b);
  }
  // poe2db gives the English where the client has no version yet: nothing to write
  if (!fromTraditional && same > english.size / 2) {
    console.warn(`${language}: poe2db's tree is in English (the client has no ${VERSION} yet); left as it is`);
    continue;
  }
  const quote = (s) => `"${s.replaceAll('"', '""')}"`;
  const csv = [...out].sort(([a], [b]) => (a < b ? -1 : a > b ? 1 : 0)).map((r) => r.map(quote).join(",")).join("\n");
  writeFileSync(join(TRS, language, OUT), csv + "\n");
  console.log(
    `${language}: ${out.size} texts written of ${english.size}${fromTraditional ? " (the Traditional Chinese made Simplified)" : ""}; ${differ} the dictionary words otherwise`,
  );
}
