// Writes trs/zh-rCN/tree_legion.csv and trs/zh-rTW/tree_legion.csv: the names of the passives a timeless jewel
// (Legion) puts on the tree, as the game's own Simplified and Traditional Chinese clients write them, which the tree,
// the timeless jewel tool and the passive lists show. They are poedb's (https://poedb.tw), whose Timeless Jewel page
// lists every one of them (AlternatePassiveSkills) in each language, the English one linking each by the same page.
// A name the dictionary already has is left to it: Tencent's client's word first (`tencent/game.csv`, which the
// dictionary reads after this file, so its row is left out here), then POB's translation; a different word there is
// printed. The passives a jewel adds to a notable (AlternatePassiveAdditions: "Add Strength", "Notable 12") have no
// name in the game, only their mods. Run again when a league adds timeless passives:
//   bun scripts/legion-names.mjs [--cache <dir>]
// The pages are fetched once into the cache folder (the system's temp folder by default), a few seconds apart.
import { existsSync, mkdirSync, readdirSync, readFileSync, writeFileSync } from "fs";
import { tmpdir } from "os";
import { join } from "path";
import { fileURLToPath } from "url";

const POEDB = "https://poedb.tw";
const PAGE = "Timeless_Jewel";
const LANGUAGES = { "zh-rCN": "cn", "zh-rTW": "tw" };
const TRS = fileURLToPath(new URL("../trs/", import.meta.url));
const OUT = "tree_legion.csv";

const args = process.argv.slice(2);
const cache = args[0] === "--cache" ? args[1] : join(tmpdir(), "pobt-poedb");
mkdirSync(cache, { recursive: true });

let fetched = false;
async function page(lang) {
  const file = join(cache, `${lang}-${PAGE}.html`);
  if (existsSync(file)) return readFileSync(file, "utf8");
  if (fetched) await new Promise((r) => setTimeout(r, 3000));
  fetched = true;
  const url = `${POEDB}/${lang}/${PAGE}`;
  const res = await fetch(url, { headers: { "user-agent": "POBT (https://github.com/huacnlee/pobt) legion-names" } });
  if (!res.ok) throw new Error(`${url}: HTTP ${res.status}`);
  const html = await res.text();
  writeFileSync(file, html);
  return html;
}

const entity = (s) =>
  s.replace(/&#0*39;|&apos;/g, "'").replaceAll("&quot;", '"').replaceAll("&lt;", "<").replaceAll("&gt;", ">").replaceAll("&amp;", "&");

// Each passive's link, by its page (the English name, "Gemling_Inquisition", in every language): its name there.
async function names(lang) {
  const out = new Map();
  for (let [, slug, name] of (await page(lang)).matchAll(/<a class="AlternatePassiveSkills" data-hover="[^"]*" href="([^"]*)">([^<]+)<\/a>/g)) {
    const prev = out.get(slug);
    name = entity(name).trim();
    if (prev && prev !== name) console.warn(`${lang}: ${slug} is both ${prev} and ${name}`);
    out.set(slug, name);
  }
  if (!out.size) throw new Error(`${lang}: no timeless passives on ${POEDB}/${lang}/${PAGE}`);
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
  return out.filter((r) => r.length > 1).map(([en, zh]) => [en.replace(/^﻿/, "").trim(), zh.trim()]);
}

// The words of `dir`'s CSV files the dictionary reads (`only`, else all but this script's), by their English.
function words(dir, only) {
  const out = new Map();
  if (!existsSync(dir)) return out;
  for (const name of readdirSync(dir).filter((n) => n.toLowerCase().endsWith(".csv") && (only ? n === only : n !== OUT)).sort()) {
    for (const [en, zh] of rows(readFileSync(join(dir, name), "utf8"))) if (zh && !out.has(en)) out.set(en, [zh, name]);
  }
  return out;
}

const english = await names("us");
for (const [language, lang] of Object.entries(LANGUAGES)) {
  const local = await names(lang);
  const dir = join(TRS, language);
  const own = words(dir);
  const tencent = words(join(dir, "tencent"), "game.csv");
  const out = new Map();
  let missing = 0;
  for (const [slug, en] of english) {
    const zh = local.get(slug);
    if (!zh || zh === en) {
      missing++;
      continue;
    }
    const other = tencent.get(en) ?? own.get(en);
    if (other) {
      if (other[0] !== zh) console.log(`${language}: ${en}: ${other[1]} has ${other[0]}, the game ${zh}`);
      continue;
    }
    out.set(en, zh);
  }
  const quote = (s) => `"${s.replaceAll('"', '""')}"`;
  const csv = [...out].sort(([a], [b]) => (a < b ? -1 : a > b ? 1 : 0)).map((r) => r.map(quote).join(",")).join("\n");
  writeFileSync(join(dir, OUT), csv + "\n");
  console.log(`${language}: ${out.size} names of ${english.size} timeless passives written; ${missing} with none`);
}
