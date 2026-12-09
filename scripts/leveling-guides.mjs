// Writes src/leveling/data/guide-poe1.json and guide-poe2.json: the Leveling tab's guide to each area of the campaign,
// poenavi's (https://github.com/buri34/poenavi, MIT, by Buri), in each language of POBT. poenavi writes its guide in
// Japanese for its own ids of areas (act1_area2); this keeps its shape (an area's guide by visit, by route, by the
// player's progress: `flags`) on the game's ids (WorldAreas.Id, the ones the log names), and its texts with their
// translations.
//
// Two steps, as the translations are made between them (by hand, or by an AI given each chunk and its glossary):
//   bun scripts/leveling-guides.mjs extract <poenavi folder> <work folder>
//     the texts not yet translated in the files written before (by their Japanese), in chunks
//     (<work>/<n>.json: [{ id, ja }]), each with the words of the game it has (<work>/<n>.glossary.json: Japanese →
//     English, Simplified Chinese (Tencent's), Traditional Chinese, Korean, from poedb's act pages, which link each
//     area, NPC, quest, monster and item by its English name, and Path of Exile 2's areas, NPCs, monsters and items in
//     Tencent's client; POBT's dictionaries for the gems' names);
//   bun scripts/leveling-guides.mjs merge <poenavi folder> <work folder>
//     the guides written with each text's translations (<work>/<n>.<language>.json: { id: text }), the ones of the
//     files written before kept for the texts that did not change.
// `<流放之路：降临 folder>` after the work folder reads Tencent's Path of Exile 2 client for its words (extract).
import { existsSync, mkdirSync, readdirSync, readFileSync, writeFileSync } from "fs";
import { readFile } from "fs/promises";
import { join } from "path";

const UA = "Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/120.0 Safari/537.36";
const DATA = new URL("../src/leveling/data/", import.meta.url);
const TRS = new URL("../trs/", import.meta.url);
export const LANGS = ["en", "zh-rCN", "zh-rTW", "ko-KR"];
const POEDB_SITE = { ja: "jp", "zh-rCN": "cn", "zh-rTW": "tw", "ko-KR": "kr" };
// The fields of a guide that are text, and those that are not.
const TEXTS = ["objective", "layout", "tips", "summary"];
const MINI_TEXTS = ["text", "voice_text"];
const CHUNK = 9000;

const [step, poenavi, work, tencentPoe2] = process.argv.slice(2);
if (!["extract", "merge"].includes(step) || !poenavi || !work) {
  console.error('usage: bun scripts/leveling-guides.mjs extract|merge <poenavi folder> <work folder> ["<流放之路：降临 folder>"]');
  process.exit(2);
}

const json = (path) => JSON.parse(readFileSync(path, "utf8"));
const key = (s) => s.toLowerCase().replace(/[^a-z0-9]/g, "");
async function get(url) {
  const res = await fetch(url, { headers: { "user-agent": UA } });
  if (!res.ok) throw new Error(`${url}: HTTP ${res.status}`);
  return res.text();
}
const entities = (s) =>
  s
    .replace(/&#(\d+);/g, (_, n) => String.fromCodePoint(Number(n)))
    .replace(/&quot;/g, '"')
    .replace(/&apos;/g, "'")
    .replace(/&amp;/g, "&")
    .trim();

// ---- the areas: poenavi's ids to the game's

const GAMES = {
  poe1: { guide: "guide_data.json", campaign: "poe1.json", acts: (name) => name.replace("Act ", ""), db: "https://poedb.tw" },
  poe2: { guide: "guide_data_poe2.json", campaign: "poe2.json", acts: (name) => name.replace("Act ", "").replace(/^幕間 (\d)$/, "I$1"), db: "https://poe2db.tw" },
};

/** The names poedb's act pages link, by the key of their English (the page's name), in each language. */
async function poedbNames(game) {
  const pages = game === "poe1" ? Array.from({ length: 10 }, (_, i) => `Act_${i + 1}`) : ["Act_1", "Act_2", "Act_3", "Act_4", "Interlude"];
  const out = {};
  for (const [lang, site] of Object.entries(POEDB_SITE)) {
    const names = new Map();
    for (const page of pages) {
      const html = await get(`${GAMES[game].db}/${site}/${page}`);
      for (const [, attrs, href, text] of html.matchAll(/<a ([^>]*?)href="(?:\/\w+\/)?([A-Z][^"/:?#]*)"[^>]*>([^<]+)<\/a>/g)) {
        // the words of the game: areas, quests, NPCs, items (by their class), monsters (a hover, no class); not the
        // site's menus ("dropdown-item", "nav-link")
        const cls = /class="([^"]*)"/.exec(attrs)?.[1].trim() ?? "";
        if (cls ? /dropdown|nav|btn/.test(cls) : !attrs.includes("data-hover")) continue;
        const english = decodeURIComponent(href).replace(/_/g, " ");
        const local = entities(text).replace(/\s*[(（][^)）]*[)）]$/, "");
        if (local && !names.has(key(english))) names.set(key(english), { english, local });
      }
    }
    out[lang] = names;
  }
  return out;
}

/** poenavi's areas of `game`: its id → the game's ids (an area the game has several of: each). */
function areaIds(game, poedb) {
  const campaign = json(new URL(GAMES[game].campaign, DATA));
  const zones = json(join(poenavi, "data", "zone_data.json")).zone_data_by_version[game];
  // the Japanese of poedb's links to the English of the page
  const fromJa = new Map([...poedb.ja.values()].map((n) => [n.local, n.english]));
  const out = {};
  const missing = [];
  // "The Dreadnought" is the game's "Dreadnought"
  const name = (s) => key(s.replace(/^the /i, ""));
  for (const [actName, list] of Object.entries(zones)) {
    const act = GAMES[game].acts(actName);
    for (const z of list) {
      const english = z.zone_en ?? fromJa.get(z.zone);
      const named = english ? Object.keys(campaign.areas).filter((id) => name(campaign.areas[id].name.en) === name(english)) : [];
      const own = named.filter((id) => campaign.areas[id].act === act);
      // an area of another act the guide goes back to in this one (Aspirants' Plaza in Act 4, 8 and 10)
      if (own.length) out[z.id] = { ids: own, act: null };
      else if (named.length) out[z.id] = { ids: named, act };
      else missing.push(`${z.id} ${z.zone} ${english ?? ""}`);
    }
  }
  return { ids: out, missing };
}

// ---- the texts

/** Each text of a guide entry, by its path in it, and the entry with each text a reference ("@<path>"). */
function texts(entry, path, out) {
  if (typeof entry === "string") return entry;
  if (Array.isArray(entry)) return entry.map((e, i) => texts(e, `${path}/${i}`, out));
  if (!entry || typeof entry !== "object") return entry;
  const copy = {};
  for (const [k, v] of Object.entries(entry)) {
    const p = `${path}/${k}`;
    const parent = path.split("/").pop();
    if (typeof v === "string" && (TEXTS.includes(k) || (parent === "mini_navi" && MINI_TEXTS.includes(k))) && v.trim()) {
      out.set(p, v);
      copy[k] = `@${p}`;
    } else copy[k] = texts(v, p, out);
  }
  return copy;
}

/** The game's words a text has, of the glossary (longest first, each once). */
function wordsIn(text, glossary) {
  const found = [];
  for (const [ja, w] of glossary) if (ja.length > 1 && text.includes(ja)) found.push([ja, w]);
  return found;
}

/** The glossary of `game`: Japanese → { en, zh-rCN, zh-rTW, ko-KR }. */
async function glossary(game, poedb) {
  const out = new Map();
  for (const [k, ja] of poedb.ja) {
    const w = { en: ja.english };
    for (const lang of ["zh-rCN", "zh-rTW", "ko-KR"]) {
      const l = poedb[lang].get(k);
      if (l) w[lang] = l.local;
    }
    if (ja.local && ja.local !== ja.english) out.set(ja.local, w);
  }
  // the areas as the campaign names them (Tencent's Path of Exile 2's in Simplified Chinese)
  const campaign = json(new URL(GAMES[game].campaign, DATA));
  const zones = json(join(poenavi, "data", "zone_data.json")).zone_data_by_version[game];
  const { ids } = areaIds(game, poedb);
  for (const list of Object.values(zones))
    for (const z of list) {
      const id = ids[z.id]?.ids[0];
      if (id) out.set(z.zone, { ...campaign.areas[id].name });
    }
  // the gems: poenavi's Japanese of each English name, and POBT's words of it
  const gemsJa = json(join(poenavi, "data", "gem_names_ja.json"));
  const dict = {};
  for (const lang of ["zh-rCN", "zh-rTW", "ko-KR"]) dict[lang] = trsWords(lang, game);
  for (const [en, ja] of Object.entries(gemsJa)) {
    const english = en.replace(/(^|\s)\S/g, (c) => c.toUpperCase());
    const w = { en: english };
    for (const lang of ["zh-rCN", "zh-rTW", "ko-KR"]) {
      const l = dict[lang].get(english) ?? dict[lang].get(english.replace(/ Support$/, ""));
      if (l) w[lang] = l;
    }
    out.set(ja, w);
  }
  if (game === "poe2" && tencentPoe2) for (const [ja, w] of out) if (w.en && tencentWords.has(w.en)) w["zh-rCN"] = tencentWords.get(w.en);
  return [...out].sort((a, b) => b[0].length - a[0].length);
}

/** English → the words of `lang` in POBT's dictionary (its CSVs; Tencent's names first in zh-rCN). */
function trsWords(lang, game) {
  const map = new Map();
  const dir = new URL(`${lang}/`, TRS);
  const files = readdirSync(dir).filter((f) => f.endsWith(".csv")).map((f) => new URL(f, dir));
  if (lang === "zh-rCN") files.unshift(new URL(game === "poe2" ? "tencent-poe2/game.csv" : "tencent/game.csv", dir));
  for (const f of files) {
    for (const line of readFileSync(f, "utf8").split(/\r?\n/)) {
      const m = /^"?((?:[^"]|"")*?)"?,"?((?:[^"]|"")*?)"?(?:,|$)/.exec(line);
      if (m && m[1] && m[2] && !map.has(m[1])) map.set(m[1].replace(/""/g, '"'), m[2].replace(/""/g, '"'));
    }
  }
  return map;
}

// Path of Exile 2's words in Tencent's client: English → Chinese of its areas, NPCs, monsters and items.
const tencentWords = new Map();
async function readTencent() {
  if (!tencentPoe2) return;
  const { FileLoader } = await import("pathofexile-dat/bundles.js");
  const schema = JSON.parse(await get("https://github.com/poe-tool-dev/dat-schema/releases/download/latest/schema.min.json"));
  const loader = await FileLoader.create({ fetchFile: (name) => readFile(join(tencentPoe2, "Bundles2", name)) });
  const SIZE = { bool: 1, u8: 1, u16: 2, i16: 2, u32: 4, i32: 4, f32: 4, enumrow: 4, string: 8, row: 8, foreignrow: 16, u64: 8, i64: 8 };
  const column = async (dir, name, col) => {
    const file = Buffer.from(await loader.getFileContents(`${dir}/${name}.datc64`));
    const rows = file.readUInt32LE(0);
    const data = file.indexOf(Buffer.from("bbbbbbbbbbbbbbbb", "hex"), 4);
    const width = (data - 4) / rows;
    const spec = schema.tables.find((t) => t.name === name && t.validFor & 2);
    let offset = 0;
    let at = -1;
    for (const c of spec.columns) {
      if (c.name === col) at = offset;
      offset += c.array ? 16 : SIZE[c.type];
    }
    return Array.from({ length: rows }, (_, i) => {
      const o = Number(file.readBigUInt64LE(4 + i * width + at));
      let end = data + o;
      while (end + 1 < file.length && (file[end] || file[end + 1])) end += 2;
      return file.toString("utf16le", data + o, end).trim();
    });
  };
  for (const [name, col] of [
    ["WorldAreas", "Name"],
    ["NPCs", "Name"],
    ["NPCs", "ShortName"],
    ["MonsterVarieties", "Name"],
    ["BaseItemTypes", "Name"],
  ]) {
    const [en, zh] = await Promise.all([column("Data/Balance", name, col), column("Data/Balance/Simplified Chinese", name, col)]);
    en.forEach((e, i) => e && zh[i] && !e.startsWith("[DNT") && !tencentWords.has(e) && tencentWords.set(e, zh[i]));
  }
  // what NPCs say, for the lines a flag is set by
  const [en, zh] = await Promise.all([column("Data/Balance", "NPCTextAudio", "Text"), column("Data/Balance/Simplified Chinese", "NPCTextAudio", "Text")]);
  en.forEach((e, i) => e && zh[i] && !tencentTexts.has(e) && tencentTexts.set(e, zh[i]));
}
const tencentTexts = new Map();

// ---- the flags: what in the log says how far the player is, which some guides depend on (poenavi's, on its ids)

// Path of Exile 1's: an area entered (main_window.py).
const ENTER = {
  act1_submergedpassage_enter: "act1_area4", act1_floodeddepths_enter: "act1_area9", act1_shipgraveyardcave_enter: "act1_area13",
  act2_westernforest_enter: "act2_area8", act2_weaverschambers_enter: "act2_area9", act2_wetlands_enter: "act2_area14",
  act3_solaris_enter: "act3_area10", act3_lunaris_enter: "act3_area13", act4_grandarena_enter: "act4_area8",
  act4_kaomstronghold_enter: "act4_area10", act5_reliquary_enter: "act5_area9", act6_wetlands_enter: "act6_area11",
  act7_crypt_enter: "act7_area4", act7_maligarosanctum_enter: "act7_area6", act7_dreadthicket_enter: "act7_area12",
  act8_solaristemple2_enter: "act8_area11", act8_lunaristemple2_enter: "act8_area16", act8_bloodaqueduct_enter: "act8_area17",
  act9_oasis_enter: "act9_area3", act10_controlblocks_enter: "act10_area4", act10_ossuary_enter: "act10_area5",
  act10_desecratedchambers_enter: "act10_area7",
};
// Path of Exile 2's: an area entered the first time, by its English name, or poenavi's id.
const FIRST = { act2_traitor_clear: "Traitor's Passage", act3_zicoatl_dead: "Jiquani's Sanctum", act3_azakbog_enter: "poe2_act3_area05", interlude3_yeti_dead: "Howling Caves" };
// Path of Exile 2's: a boss speaking (its name before ": " in the log), or a line of an NPC's.
const SPEAKERS = {
  act1_rustking_dead: "The Rust King", act1_draven_dead: "Draven, the Eternal Praetor", act1_asinia_dead: "Asinia, the Praetor's Consort",
  act3_queenfilth_dead: "Queen of Filth", act4_hartlin_dead: "Captain Hartlin", interlude1_veynar_dead: "Oswin, The Dread Warden",
};
const PHRASES = { act4_tavakai_dead: ["The Hooded One", "It is over, Tavakai."], interlude1_siora_dead: ["Una", "The fey spirits!"] };
// Areas a visit counts in again after the town, the same area entered twice (main_window.py `always_count_zones`).
const RECOUNT = ["act5_area5", "act10_area3", "act8_area20", "act9_area2"];

/** The flags of `game` on the game's ids, and what sets each in each language. */
function flagsOf(game, ids) {
  const zones = Object.values(json(join(poenavi, "data", "zone_data.json")).zone_data_by_version[game]).flat();
  const idsOf = (zone) => {
    const z = zones.find((x) => x.id === zone || x.zone_en === zone);
    return z ? (ids[z.id]?.ids ?? []) : [];
  };
  const out = { enter: {}, first: {}, says: {}, recount: RECOUNT.flatMap(idsOf) };
  if (game === "poe1") for (const [flag, zone] of Object.entries(ENTER)) out.enter[flag] = idsOf(zone);
  else {
    for (const [flag, zone] of Object.entries(FIRST)) out.first[flag] = idsOf(zone);
    const local = (english) => {
      const names = { en: english };
      if (tencentWords.has(english)) names["zh-rCN"] = tencentWords.get(english);
      for (const lang of ["zh-rTW", "ko-KR"]) {
        const n = poedbs.poe2[lang].get(key(english));
        if (n) names[lang] = n.local;
      }
      return names;
    };
    for (const [flag, speaker] of Object.entries(SPEAKERS)) out.says[flag] = { speaker: local(speaker) };
    for (const [flag, [speaker, line]] of Object.entries(PHRASES)) {
      const text = [...tencentTexts].find(([e]) => e.startsWith(line));
      const speakers = local(speaker);
      // the line's own words are Tencent's client's only: the others' are not known
      out.says[flag] = { speaker: { en: speakers.en, ...(text ? { "zh-rCN": speakers["zh-rCN"] } : {}) }, line: { en: line, ...(text ? { "zh-rCN": text[1].slice(0, 12) } : {}) } };
    }
  }
  for (const [flag, list] of Object.entries({ ...out.enter, ...out.first })) if (!list.length) console.log(`${game}: flag ${flag} has no area`);
  return out;
}

// ---- the maps: poenavi's pictures of an area's layouts (maps/<PoE1|PoE2>/<its Japanese name>[~<route>][#2]/…,
// "#2" the area as Acts 6 to 10 have it), made SVG paths (scripts/leveling-maps.mjs): src/leveling/data/maps-<game>.json,
// `{ areas: { <id>: { <route or "">: [<n of maps>] } }, maps: [{ w, h, layers: [{ c, d }] }] }`.

async function mapsOf(game, ids) {
  const { vectorize } = await import("./leveling-maps.mjs");
  const folder = game === "poe1" ? "PoE1" : "PoE2";
  const dir = join(poenavi, "maps", folder);
  const zones = Object.entries(json(join(poenavi, "data", "zone_data.json")).zone_data_by_version[game]).flatMap(([act, list]) =>
    list.map((z) => ({ ...z, act: Number(GAMES[game].acts(act).replace("I", "")) || 0 })),
  );
  const out = { areas: {}, maps: [] };
  const lost = [];
  for (const name of existsSync(dir) ? readdirSync(dir).sort() : []) {
    const [, ja, route = "", part2] = /^(.*?)(?:~([a-z_]+))?(#2)?$/.exec(name);
    // the area of that name in the acts of its part (1 to 5, or 6 to 10 with "#2")
    const zone = zones.filter((z) => z.zone === ja && (game === "poe2" || (part2 ? z.act >= 6 : z.act <= 5)));
    let areaIds = [...new Set(zone.flatMap((z) => ids[z.id]?.ids ?? []))];
    // a name poenavi's areas have not: the game's area of that Japanese name (poedb's), in the acts of its part
    if (!areaIds.length) {
      const campaign = json(new URL(GAMES[game].campaign, DATA));
      const english = [...poedbs[game].ja.values()].find((n) => n.local === ja)?.english;
      const named = english ? Object.keys(campaign.areas).filter((id) => key(campaign.areas[id].name.en.replace(/^the /i, "")) === key(english.replace(/^the /i, ""))) : [];
      // the one of its part, else the one there is (an area only Acts 6 to 10 have, its folder without "#2")
      const ofPart = named.filter((id) => {
        const act = Number(campaign.areas[id].act.replace("I", "")) || 0;
        return game === "poe2" || (part2 ? act >= 6 : act <= 5);
      });
      areaIds = ofPart.length ? ofPart : named;
    }
    if (!areaIds.length) {
      lost.push(name);
      continue;
    }
    const files = readdirSync(join(dir, name)).filter((f) => /\.(png|jpe?g)$/i.test(f)).sort((a, b) => a.localeCompare(b, "en", { numeric: true }));
    const n = [];
    for (const f of files) {
      n.push(out.maps.length);
      out.maps.push(await vectorize(join(dir, name, f)));
    }
    for (const id of areaIds) (out.areas[id] ??= {})[route] = n;
  }
  if (lost.length) console.log(`${game}: maps of no area: ${lost.join(", ")}`);
  writeFileSync(new URL(`maps-${game}.json`, DATA), JSON.stringify(out) + "\n");
  console.log(`maps-${game}.json: ${out.maps.length} maps of ${Object.keys(out.areas).length} areas`);
}

// ---- the steps

/** The translations of the files written before, by the Japanese they translate. */
function known() {
  const out = new Map();
  for (const game of Object.keys(GAMES)) {
    const file = new URL(`guide-${game}.json`, DATA);
    if (!existsSync(file)) continue;
    for (const t of Object.values(json(file).texts)) out.set(t.ja, t);
  }
  return out;
}

mkdirSync(work, { recursive: true });
const before = known();
const shapes = {};
const all = new Map();
const poedbs = {};
for (const game of Object.keys(GAMES)) {
  poedbs[game] = await poedbNames(game);
  const guide = json(join(poenavi, GAMES[game].guide));
  const { ids, missing } = areaIds(game, poedbs[game]);
  if (missing.length) console.log(`${game}: poenavi's areas the campaign has not: ${missing.join("; ")}`);
  const strings = new Map();
  // each area's guide, and those an act has of an area of another act (`byAct`), which it shows while the run is in
  // that act; the area's own when it has none
  const areas = {};
  const byAct = {};
  const later = [];
  for (const [zone, entry] of Object.entries(guide)) {
    const shaped = texts(entry, `${game}/${zone}`, strings);
    const at = ids[zone];
    if (!at) continue;
    for (const id of at.ids) {
      if (at.act) ((byAct[at.act] ??= {})[id] = shaped), later.push([id, shaped]);
      else areas[id] = shaped;
    }
  }
  for (const [id, shaped] of later) areas[id] ??= shaped;
  shapes[game] = { areas, byAct, strings, ids };
  for (const [p, ja] of strings) all.set(p, ja);
}

if (step === "extract") {
  await readTencent();
  // each Japanese once, but those translated before
  const todo = [...new Set(all.values())].filter((ja) => !before.has(ja));
  const chunks = [];
  let chunk = [];
  let size = 0;
  for (const ja of todo) {
    if (size + ja.length > CHUNK && chunk.length) chunks.push(chunk), (chunk = []), (size = 0);
    chunk.push(ja);
    size += ja.length;
  }
  if (chunk.length) chunks.push(chunk);
  const glossaries = { poe1: await glossary("poe1", poedbs.poe1), poe2: await glossary("poe2", poedbs.poe2) };
  const gameOf = new Map();
  for (const [p, ja] of all) if (!gameOf.has(ja)) gameOf.set(ja, p.split("/")[0]);
  chunks.forEach((list, n) => {
    const name = String(n + 1).padStart(2, "0");
    const items = list.map((ja, i) => ({ id: `${name}-${i}`, game: gameOf.get(ja), ja }));
    writeFileSync(join(work, `${name}.json`), JSON.stringify(items, null, 1));
    const words = {};
    for (const it of items) for (const [ja, w] of wordsIn(it.ja, glossaries[it.game])) words[ja] = w;
    writeFileSync(join(work, `${name}.glossary.json`), JSON.stringify(words, null, 1));
  });
  console.log(`${todo.length} texts to translate (${todo.reduce((n, t) => n + t.length, 0)} characters) in ${chunks.length} chunks, ${before.size} translated before`);
} else {
  await readTencent();
  // the translations of the work folder, by Japanese
  const made = new Map();
  for (const f of readdirSync(work).filter((f) => /^\d+\.json$/.test(f))) {
    const items = json(join(work, f));
    const n = f.replace(".json", "");
    const by = {};
    for (const lang of LANGS) by[lang] = existsSync(join(work, `${n}.${lang}.json`)) ? json(join(work, `${n}.${lang}.json`)) : {};
    for (const it of items) {
      const t = { ja: it.ja };
      for (const lang of LANGS) if (by[lang][it.id]) t[lang] = by[lang][it.id];
      made.set(it.ja, t);
    }
  }
  // The game's names the translations left in English (the glossary had not them): each as the language's client
  // names it, when one of the sources has it (Tencent's Path of Exile 2 client in Simplified Chinese, poedb's pages,
  // POBT's dictionaries); else left as it is.
  const NAME = /[A-Z][A-Za-z'’-]*(?:(?:, | )(?:(?:the|of|and|a|in|to)\s)*[A-Z][A-Za-z'’-]*)*/g;
  const dicts = {};
  for (const lang of ["zh-rCN", "zh-rTW", "ko-KR"]) dicts[lang] = { poe1: trsWords(lang, "poe1"), poe2: trsWords(lang, "poe2") };
  const pages = new Map();
  const localName = async (english, lang, game) => {
    if (english.length < 4 || !/[a-z]/.test(english)) return null;
    if (game === "poe2" && lang === "zh-rCN" && tencentWords.has(english)) return tencentWords.get(english);
    const db = poedbs[game][lang].get(key(english));
    if (db) return db.local;
    const dict = dicts[lang][game].get(english);
    if (dict && !/^[\x00-\x7f]*$/.test(dict)) return dict;
    const site = `${GAMES[game].db}/${POEDB_SITE[lang]}`;
    const k = `${site}|${english}`;
    if (!pages.has(k)) {
      const res = await fetch(`${site}/${english.replace(/ /g, "_").replace(/['’]/g, "")}`, { headers: { "user-agent": UA } }).catch(() => null);
      const m = res?.ok ? /og:title" content="([^"]+)"/.exec(await res.text()) : null;
      const local = m ? entities(m[1]).replace(/\s*[-–|].*$/, "") : null;
      pages.set(k, local && !/^[\x00-\x7f]*$/.test(local) ? local : null);
    }
    return pages.get(k);
  };
  let localized = 0;
  for (const [ja, t] of made) {
    const game = [...all].find(([, j]) => j === ja)?.[0].split("/")[0] ?? "poe1";
    for (const lang of ["zh-rCN", "zh-rTW", "ko-KR"]) {
      if (!t[lang]) continue;
      const plain = t[lang].replace(/<[^>]+>|\[[a-z_]+\]/g, " ");
      for (const english of new Set(plain.match(NAME) ?? [])) {
        const local = await localName(english, lang, game);
        if (local) (t[lang] = t[lang].split(english).join(local)), localized++;
      }
    }
  }
  console.log(`${localized} names left in English put in the language's words`);
  const lacking = [];
  for (const game of Object.keys(GAMES)) {
    const { areas, byAct, strings } = shapes[game];
    const out = { source: "poenavi (https://github.com/buri34/poenavi, MIT, Copyright (c) Buri)", flags: flagsOf(game, shapes[game].ids), texts: {}, areas, byAct };
    for (const [p, ja] of strings) {
      const t = { ...(before.get(ja) ?? {}), ...(made.get(ja) ?? {}), ja };
      for (const lang of LANGS) if (!t[lang]) lacking.push(`${lang} ${p}`);
      out.texts[p] = t;
    }
    writeFileSync(new URL(`guide-${game}.json`, DATA), JSON.stringify(out) + "\n");
    console.log(`guide-${game}.json: ${Object.keys(areas).length} areas, ${strings.size} texts`);
    await mapsOf(game, shapes[game].ids);
  }
  if (lacking.length) console.log(`${lacking.length} translations lacking: ${lacking.slice(0, 20).join("; ")}${lacking.length > 20 ? "…" : ""}`);
}
