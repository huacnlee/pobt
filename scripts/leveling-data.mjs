// Writes src/leveling/data/poe1.json and poe2.json: the campaign the Leveling tab follows a character through, its
// areas by act (each area's id, as the game's log names it when it makes the area, `Generating level 12 area
// "1_1_7_1"`; its level; whether it is a town or has a waypoint) with their names in each language of POBT; and, of
// Path of Exile 1, which quest gives or which vendor sells each gem to each class, with the quests' and NPCs' names.
// - Path of Exile 1's areas, quests and gems: exile-leveling (https://github.com/HeartofPhos/exile-leveling, MIT),
//   made from the game's files and kept up as leagues come out.
// - Path of Exile 2's areas: Tencent's client (流放之路：降临), which has the English and the Simplified Chinese of
//   WorldAreas row for row; read with pathofexile-dat (its bundles, MIT), which Bun installs on its own.
// - The names in Simplified Chinese (Tencent's), Traditional Chinese and Korean of Path of Exile 1, and in Traditional
//   Chinese and Korean of Path of Exile 2: poedb's act pages (poedb.tw/cn, /tw, /kr; poe2db.tw), which link each area,
//   quest and NPC by its English name. Path of Exile 2's Simplified Chinese is the Tencent client's own.
// Run again when a league changes the campaign:
//   bun scripts/leveling-data.mjs "C:/WeGameApps/WeGameApps/rail_apps/流放之路：降临(2002052)"
import { mkdirSync, writeFileSync } from "fs";
import { readFile } from "fs/promises";
import { join } from "path";
import { FileLoader } from "pathofexile-dat/bundles.js";

const EXILE_LEVELING = "https://raw.githubusercontent.com/HeartofPhos/exile-leveling/main/common/data/json";
const SCHEMA = "https://github.com/poe-tool-dev/dat-schema/releases/download/latest/schema.min.json";
const UA = "Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/120.0 Safari/537.36";
const OUT = new URL("../src/leveling/data/", import.meta.url);
// poedb's sites by POBT's languages (trs/<language>).
const POEDB = { "zh-rCN": "cn", "zh-rTW": "tw", "ko-KR": "kr" };

const tencentPoe2 = process.argv[2];
if (!tencentPoe2) {
  console.error('usage: bun scripts/leveling-data.mjs "<流放之路：降临 folder>"');
  process.exit(2);
}

async function get(url) {
  const res = await fetch(url, { headers: { "user-agent": UA } });
  if (!res.ok) throw new Error(`${url}: HTTP ${res.status}`);
  return res.text();
}
const json = async (url) => JSON.parse(await get(url));

/** What a name is joined by across the sources: its letters and digits ("Prisoner's Gate" and poedb's
 * "Prisoners_Gate" are the same). */
const key = (s) => s.toLowerCase().replace(/[^a-z0-9]/g, "");
const entities = (s) =>
  s
    .replace(/&#(\d+);/g, (_, n) => String.fromCodePoint(Number(n)))
    .replace(/&quot;/g, '"')
    .replace(/&apos;/g, "'")
    .replace(/&amp;/g, "&")
    .trim();

/** The names poedb's `pages` (of one language) link, by kind ("WorldAreas", "Quest", "NPCs") and the key of the
 * English name of the page each links to; the first of a name wins. */
async function poedb(site, pages) {
  const names = { site, WorldAreas: new Map(), Quest: new Map(), NPCs: new Map(), npcEnglish: new Map() };
  for (const page of pages) {
    const html = await get(`${site}/${page}`);
    for (const [, kind, href, text] of html.matchAll(/<a class="(WorldAreas|Quest|NPCs)"[^>]*?href="([^"]+)"[^>]*>([^<]+)<\/a>/g)) {
      const english = decodeURIComponent(href.replace(/^\/\w+\//, "")).replace(/_/g, " ");
      // an NPC's link says what the NPC trades in: "古斯特(武器交易)"
      const local = kind === "NPCs" ? entities(text).replace(/\s*[(（][^)）]*[)）]$/, "") : entities(text);
      if (!names[kind].has(key(english))) names[kind].set(key(english), local);
      if (kind === "NPCs") names.npcEnglish.set(key(english), english);
    }
  }
  return names;
}

/** The name poedb's own page of `english` (on `site`) gives it: what an act's page links by another name or not at
 * all (an area reached only from another's page, an NPC of a quest). Null when poedb has no page of it, or a page
 * with no name of the language. */
async function pageName(site, english) {
  const res = await fetch(`${site}/${english.replace(/ /g, "_").replace(/'/g, "")}`, { headers: { "user-agent": UA } });
  if (!res.ok) return null;
  const m = /og:title" content="([^"]+)"/.exec(await res.text());
  return m ? entities(m[1]) : null;
}

/** `english` in each language: as the language's act pages link `kind`, else as its own page names it. */
async function named(english, kind, languages) {
  const out = { en: english };
  for (const [lang, names] of Object.entries(languages)) {
    const local = names[kind].get(key(english)) ?? (await pageName(names.site, english));
    if (local) out[lang] = local;
  }
  return out;
}

/** The names a language lacks, to say. */
const missing = {};
function check(what, name, languages) {
  for (const lang of languages) if (!name[lang]) (missing[lang] ??= []).push(`${what} ${name.en}`);
}

/** The areas of an act, in the order a player meets them: its town first, then by level. */
const byProgress = (areas) => (a, b) =>
  Number(areas[b].town) - Number(areas[a].town) || areas[a].level - areas[b].level || a.localeCompare(b, "en", { numeric: true });

/** An act's route: its areas in order, one of the ids of an area the game has several of ("The Halani Gates": G2_3,
 * G2_3a, G2_3s, the same place as the story moves on), each id still known by `areas`. */
function route(areas, act) {
  const ids = Object.keys(areas).filter((id) => areas[id].act === act).sort(byProgress(areas));
  const names = new Set();
  return ids.filter((id) => !names.has(areas[id].name.en) && names.add(areas[id].name.en));
}

// ---- Path of Exile 1

async function poe1() {
  const [areas, quests, gems, characters] = await Promise.all(
    ["areas", "quests", "gems", "characters"].map((f) => json(`${EXILE_LEVELING}/${f}.json`)),
  );
  const languages = {};
  for (const [lang, site] of Object.entries(POEDB)) {
    languages[lang] = await poedb(`https://poedb.tw/${site}`, Array.from({ length: 10 }, (_, i) => `Act_${i + 1}`));
  }
  const out = { game: "poe1", acts: [], areas: {}, quests: {}, npcs: {}, gems: {}, classes: {} };
  // The campaign's areas: acts 1 to 10, not the Labyrinth's trials or the arenas off it; its plaza (Aspirants' Plaza,
  // reached from Act 3 on) is one.
  for (const a of Object.values(areas)) {
    if (a.act < 1 || a.act > 10 || /Labyrinth_boss|^ffa/.test(a.id)) continue;
    const name = await named(a.name, "WorldAreas", languages);
    check("area", name, Object.keys(POEDB));
    out.areas[a.id] = { act: String(a.act), level: a.level, town: a.is_town_area, wp: a.has_waypoint, name };
  }
  for (let act = 1; act <= 10; act++) out.acts.push({ act: String(act), areas: route(out.areas, String(act)) });
  // Each gem's offers: given by a quest's NPC, or sold by an NPC once the quest is done, to some classes. An offer
  // of Tencent's realm only ("a2q9b_tencent": its The Root of the Problem rewards gems) says so. An NPC poedb has no
  // page of in any language is none the player meets (the game's "Tutorial NPC"): the offer names no NPC. No classes:
  // every class (Siosa and Lilly Roth sell every gem).
  // exile-leveling names some NPCs short: "Dialla" is the game's (and poedb's) "Lady Dialla".
  const fullName = (english) => {
    const ends = [...languages["zh-rCN"].npcEnglish.values()].filter((n) => n !== english && n.endsWith(` ${english}`));
    return ends.length === 1 ? ends[0] : english;
  };
  const npc = async (short) => {
    if (!short) return undefined;
    const english = fullName(short);
    if (!(english in out.npcs)) {
      const name = await named(english, "NPCs", languages);
      out.npcs[english] = Object.keys(name).length > 1 ? name : null;
      if (out.npcs[english]) check("NPC", name, Object.keys(POEDB));
    }
    return out.npcs[english] ? english : undefined;
  };
  for (const q of Object.values(quests)) {
    let gives = false;
    for (const [id, offer] of Object.entries(q.reward_offers)) {
      const tencent = id.endsWith("_tencent") || undefined;
      for (const [gem, { classes }] of Object.entries(offer.quest ?? {})) {
        if (!gems[gem]) continue;
        (out.gems[gem] ??= []).push({ quest: q.id, npc: await npc(offer.quest_npc), classes, sold: false, tencent });
        gives = true;
      }
      for (const [gem, { classes, npc: seller }] of Object.entries(offer.vendor ?? {})) {
        if (!gems[gem]) continue;
        (out.gems[gem] ??= []).push({ quest: q.id, npc: await npc(seller), classes, sold: true, tencent });
        gives = true;
      }
    }
    if (!gives) continue;
    const name = await named(q.name, "Quest", languages);
    check("quest", name, Object.keys(POEDB));
    out.quests[q.id] = { act: String(q.act), name };
  }
  for (const [cls, c] of Object.entries(characters)) out.classes[cls] = { start: c.start_gem_id, chest: c.chest_gem_id };
  for (const [k, v] of Object.entries(out.npcs)) if (!v) delete out.npcs[k];
  return out;
}

// ---- Path of Exile 2

const SIZE = { bool: 1, u8: 1, u16: 2, i16: 2, u32: 4, i32: 4, f32: 4, enumrow: 4, string: 8, row: 8, foreignrow: 16, u64: 8, i64: 8 };

/** The `columns` (strings, i32s and bools) of Path of Exile 2's `name` in `dir` of the client `loader`, by row. Strings
 * are read to their first NUL: Tencent's Chinese end in two bytes, not the four pathofexile-dat's reader waits for. */
async function table(loader, schema, dir, name, columns) {
  const file = Buffer.from(await loader.getFileContents(`${dir}/${name}.datc64`));
  const rows = file.readUInt32LE(0);
  const data = file.indexOf(Buffer.from("bbbbbbbbbbbbbbbb", "hex"), 4);
  const width = (data - 4) / rows;
  const spec = schema.tables.find((t) => t.name === name && t.validFor & 2);
  const at = {};
  let offset = 0;
  for (const c of spec.columns) {
    if (columns.includes(c.name)) at[c.name] = { offset, type: c.type };
    offset += c.array ? 16 : SIZE[c.type];
  }
  if (offset !== width) throw new Error(`${name}: the schema's rows are ${offset} bytes, the file's ${width}`);
  const text = (o) => {
    let end = data + o;
    while (end + 1 < file.length && (file[end] || file[end + 1])) end += 2;
    return file.toString("utf16le", data + o, end).trim();
  };
  return Array.from({ length: rows }, (_, i) =>
    Object.fromEntries(
      columns.map((c) => {
        const p = 4 + i * width + at[c].offset;
        const type = at[c].type;
        return [c, type === "string" ? text(Number(file.readBigUInt64LE(p))) : type === "bool" ? file[p] !== 0 : file.readInt32LE(p)];
      }),
    ),
  );
}

async function poe2() {
  const schema = JSON.parse(await get(SCHEMA));
  const loader = await FileLoader.create({ fetchFile: (name) => readFile(join(tencentPoe2, "Bundles2", name)) });
  const columns = ["Id", "Name", "Act", "IsTown", "HasWaypoint", "AreaLevel"];
  const [english, chinese] = await Promise.all([
    table(loader, schema, "Data/Balance", "WorldAreas", columns),
    table(loader, schema, "Data/Balance/Simplified Chinese", "WorldAreas", columns),
  ]);
  if (english.length !== chinese.length) throw new Error(`WorldAreas: ${english.length} English rows, ${chinese.length} Chinese`);
  const pages = ["Act_1", "Act_2", "Act_3", "Act_4", "Interlude"];
  const languages = {};
  for (const lang of ["zh-rTW", "ko-KR"]) languages[lang] = await poe2db(`https://poe2db.tw/${POEDB[lang]}`, pages);
  const out = { game: "poe2", acts: [], areas: {} };
  // The campaign: the acts' areas (G<act>_…) and the interludes' (P<n>_…, act 6 in the game's files); not the
  // game's placeholders ("[DNT]").
  for (const [i, row] of english.entries()) {
    const m = /^(?:G(\d+)|P(\d+))_/.exec(row.Id);
    // its acts' maps (G1_WorldMap) are no areas, of level 0
    if (!m || !row.Name || row.Name.startsWith("[DNT") || row.AreaLevel < 1) continue;
    if (chinese[i].Id !== row.Id) throw new Error(`WorldAreas row ${i}: ${row.Id} is ${chinese[i].Id} in Chinese`);
    const name = { ...(await named(row.Name, "WorldAreas", languages)), "zh-rCN": chinese[i].Name };
    check("area", name, ["zh-rCN", "zh-rTW", "ko-KR"]);
    out.areas[row.Id] = { act: m[1] ?? `I${m[2]}`, level: row.AreaLevel, town: row.IsTown, wp: row.HasWaypoint, name };
  }
  for (const act of ["1", "2", "3", "4", "I1", "I2", "I3"]) out.acts.push({ act, areas: route(out.areas, act) });
  return out;
}

const poe2db = poedb;

mkdirSync(OUT, { recursive: true });
for (const [file, make] of [
  ["poe1.json", poe1],
  ["poe2.json", poe2],
]) {
  for (const k of Object.keys(missing)) delete missing[k];
  const data = await make();
  writeFileSync(new URL(file, OUT), JSON.stringify(data) + "\n");
  const counts = Object.entries(data).filter(([, v]) => typeof v === "object").map(([k, v]) => `${Object.keys(v).length} ${k}`);
  console.log(`${file}: ${counts.join(", ")}`);
  for (const [lang, list] of Object.entries(missing)) console.log(`  ${lang} lacks ${list.length}: ${list.join(", ")}`);
}
