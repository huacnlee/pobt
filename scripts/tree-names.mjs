// Writes trs/<language>/tree_official.csv: the words of the passive tree (its passives' names, mods and reminder
// text, its masteries' effects, its classes' and ascendancies' names and the ascendancies' flavour text) as the
// realm's own passive tree page words them, for those the language's other files do not have yet: a league's new
// passives ("Arcane Conservation", 奥术节约), its bloodlines. Each site's page carries the tree in the format of Grinding
// Gear Games' export (https://github.com/grindinggear/skilltree-export), which is the English: a passive by its id, a
// mastery's effect by its own, a mod by its place among its passive's.
// - zh-rCN: Tencent's site (https://poe.game.qq.com/passive-skill-tree)
// - zh-rTW: Garena's site (https://pathofexile.tw/passive-skill-tree)
// - ko-KR: Kakao's site (https://poe.game.daum.net/passive-skill-tree)
// A text the dictionary already has (exactly, or as a template of its numbers) is left to it; a different word there
// is counted. Run again when a league changes the tree (after the sites have it):
//   bun scripts/tree-names.mjs
import { existsSync, readdirSync, readFileSync, writeFileSync } from "fs";
import { join } from "path";
import { fileURLToPath } from "url";

const UA = "Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/120.0 Safari/537.36";
const ENGLISH = "https://raw.githubusercontent.com/grindinggear/skilltree-export/master/data.json";
const SITES = {
  "zh-rCN": "https://poe.game.qq.com/passive-skill-tree",
  "zh-rTW": "https://pathofexile.tw/passive-skill-tree",
  "ko-KR": "https://poe.game.daum.net/passive-skill-tree",
};
const TRS = fileURLToPath(new URL("../trs/", import.meta.url));
const OUT = "tree_official.csv";

async function get(url) {
  const res = await fetch(url, { headers: { "user-agent": UA } });
  if (!res.ok) throw new Error(`${url}: HTTP ${res.status}`);
  return res.text();
}

// The tree a site's page gives its viewer: `var passiveSkillTreeData = {...}`, its object to the brace that closes it.
function treeOf(html, url) {
  const at = html.indexOf("passiveSkillTreeData");
  const start = at < 0 ? -1 : html.indexOf("{", at);
  if (start < 0) throw new Error(`${url}: no passiveSkillTreeData`);
  let depth = 0;
  let quoted = false;
  for (let i = start; i < html.length; i++) {
    const c = html[i];
    if (quoted) {
      if (c === "\\") i++;
      else if (c === '"') quoted = false;
    } else if (c === '"') quoted = true;
    else if (c === "{") depth++;
    else if (c === "}" && --depth === 0) return JSON.parse(html.slice(start, i + 1));
  }
  throw new Error(`${url}: passiveSkillTreeData does not close`);
}

// The texts of a tree, by where they are: "node 60085 name", "node 60085 stat 0", "mastery 48385 stat 0", "class 0
// ascendancy 1 flavour". A text of several lines is one, as the tree has it; the game's markup ("[LightningBolt::30|
// Lightning Bolt]") as what it shows, as POB has it.
function texts(tree) {
  const out = new Map();
  const put = (key, s) => typeof s === "string" && s.trim() && out.set(key, s.replace(/\[([^\]|]*\|)?([^\]]*)\]/g, "$2"));
  for (const [id, node] of Object.entries(tree.nodes ?? {})) {
    put(`node ${id} name`, node.name);
    (node.stats ?? []).forEach((s, i) => put(`node ${id} stat ${i}`, s));
    (node.reminderText ?? []).forEach((s, i) => put(`node ${id} reminder ${i}`, s));
    for (const effect of node.masteryEffects ?? []) {
      (effect.stats ?? []).forEach((s, i) => put(`mastery ${effect.effect} stat ${i}`, s));
      (effect.reminderText ?? []).forEach((s, i) => put(`mastery ${effect.effect} reminder ${i}`, s));
    }
  }
  const classes = [...(tree.classes ?? []), ...(tree.alternate_ascendancies ?? []).map((a) => ({ ascendancies: [a] }))];
  classes.forEach((c, i) => {
    put(`class ${i} name`, c.name);
    (c.ascendancies ?? []).forEach((a, j) => {
      put(`class ${i} ascendancy ${a.id ?? j} name`, a.name);
      put(`class ${i} ascendancy ${a.id ?? j} flavour`, a.flavourText);
    });
  });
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

// The words the dictionary has of `language` but this file: its CSV files, then tencent/game.csv, as it reads them.
function known(language) {
  const dir = join(TRS, language);
  const exact = new Map();
  const shapes = new Set();
  const files = readdirSync(dir).filter((n) => n.toLowerCase().endsWith(".csv") && n !== OUT).sort().map((n) => join(dir, n));
  if (existsSync(join(dir, "tencent", "game.csv"))) files.push(join(dir, "tencent", "game.csv"));
  for (const file of files) {
    for (const [en, zh] of rows(readFileSync(file, "utf8"))) {
      for (const [e, z] of [[en, zh], ...(en.includes("\n") ? zip(en.split("\n"), zh.split("\n")) : [])]) {
        if (!exact.has(e)) exact.set(e, z);
        shapes.add(shape(e)).add(shape(e).toLowerCase());
      }
    }
  }
  return { exact, has: (en) => exact.has(en) || shapes.has(shape(en)) || shapes.has(shape(en).toLowerCase()) };
}
const zip = (a, b) => (a.length === b.length ? a.map((x, i) => [x, b[i]]) : []);

const english = JSON.parse(await get(ENGLISH));
const en = texts(english);
for (const [language, url] of Object.entries(SITES)) {
  let tree;
  try {
    tree = treeOf(await get(url), url);
  } catch (e) {
    console.warn(`${language}: ${e.message}; left as it is`);
    continue;
  }
  if (tree.tree !== english.tree) console.warn(`${language}: the site's tree is "${tree.tree}", the export's "${english.tree}"`);
  const local = texts(tree);
  const dict = known(language);
  const out = new Map();
  let unmatched = 0;
  let differ = 0;
  const add = (e, z) => {
    e = e.trim();
    z = z.trim();
    if (!e || !z || e === z) return;
    if (dict.has(e)) {
      const had = dict.exact.get(e);
      if (had !== undefined && had !== z) differ++;
      return;
    }
    if (!out.has(e)) out.set(e, z);
  };
  for (const [key, e] of en) {
    const z = local.get(key);
    if (z === undefined) {
      unmatched++;
      continue;
    }
    // a text of several lines also line by line, as the screens draw it, when the lines are as many
    add(e, z);
    if (e.includes("\n")) for (const [a, b] of zip(e.split("\n"), z.split("\n"))) add(a, b);
  }
  const quote = (s) => `"${s.replaceAll('"', '""')}"`;
  const csv = [...out].sort(([a], [b]) => (a < b ? -1 : a > b ? 1 : 0)).map((r) => r.map(quote).join(",")).join("\n");
  writeFileSync(join(TRS, language, OUT), csv + "\n");
  console.log(
    `${language}: ${out.size} texts written of ${en.size}; ${unmatched} not on the site's tree, ${differ} the dictionary words otherwise`,
  );
}
