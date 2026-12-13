// Adds to src/leveling/data/poe2.json the acts of Path of Exile 2 that Tencent's client (whose WorldAreas
// leveling-data.mjs reads) does not have yet: 1.0's Acts 5 and 6, from poe2db (https://poe2db.tw). Its act page lists
// the act's areas with their levels, waypoints and towns; each area's page gives its id, as the game's log names it
// (`Generating level 54 area "G5_1"`); its pages in Traditional Chinese and Korean, the clients' own names.
// Simplified Chinese is Tencent's: until its client has the act, the Traditional made Simplified (hans.swift, on
// macOS). Run after leveling-data.mjs, until Tencent's client has these acts (then leveling-data.mjs has them):
//   bun scripts/leveling-poe2-acts.mjs [act ...]        (acts: 5 6 by default)
import { execFileSync } from "child_process";
import { readFileSync, writeFileSync } from "fs";
import { fileURLToPath } from "url";

const UA = "Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/120.0 Safari/537.36";
const FILE = new URL("../src/leveling/data/poe2.json", import.meta.url);
const ACTS = process.argv.slice(2).length ? process.argv.slice(2) : ["5", "6"];

async function get(url) {
  for (let i = 0; ; i++) {
    const res = await fetch(url, { headers: { "user-agent": UA } });
    if (res.ok) return res.text();
    if (i >= 2) throw new Error(`${url}: HTTP ${res.status}`);
    await new Promise((r) => setTimeout(r, 1000 * (i + 1)));
  }
}
const text = (html) => html.replace(/<[^>]+>/g, "").replace(/&#0?39;|&apos;/g, "'").replace(/&amp;/g, "&").trim();

/** The act's areas as its page lists them: page, English name, level, waypoint, town. */
async function areasOf(act) {
  const html = await get(`https://poe2db.tw/us/Act_${act}`);
  const rows = [...html.matchAll(/<tr><td><a class="WorldAreas"[^>]*href="([^"]+)">([^<]+)<\/a><\/td><td>(\d+)(.*?)<\/td>/g)];
  const seen = new Set();
  return rows
    .map(([, page, name, level, icons]) => ({ page, name: text(name), level: Number(level), wp: /waypoint24|town24/.test(icons), town: /town24/.test(icons) }))
    .filter((a) => !seen.has(a.page) && seen.add(a.page));
}

/** The area's id, and its name in a language's poe2db (tw, kr). */
async function idOf(page) {
  const html = await get(`https://poe2db.tw/us/${page}`);
  const id = html.replace(/<[^>]+>/g, " ").match(/Id:\s*([A-Za-z0-9_]+)/)?.[1];
  if (!id) throw new Error(`${page}: no id`);
  return id;
}
async function nameIn(lang, page) {
  const html = await get(`https://poe2db.tw/${lang}/${page}`);
  return text(html.match(/<title>([^<]*)<\/title>/)?.[1] ?? "").split(" - ")[0].trim();
}

function simplified(names) {
  const out = execFileSync("swift", [fileURLToPath(new URL("hans.swift", import.meta.url))], { input: names.join("\n"), encoding: "utf8" }).split("\n");
  if (out.length !== names.length) throw new Error(`hans.swift gave ${out.length} lines of ${names.length}`);
  return out;
}

const data = JSON.parse(readFileSync(FILE, "utf8"));
for (const act of ACTS) {
  const listed = await areasOf(act);
  if (!listed.length) throw new Error(`Act ${act}: poe2db lists no areas`);
  const areas = [];
  for (const a of listed) {
    const id = await idOf(a.page);
    if (data.areas[id] && data.areas[id].act !== act) throw new Error(`${id} is already Act ${data.areas[id].act}'s`);
    const tw = await nameIn("tw", a.page);
    const kr = await nameIn("kr", a.page);
    areas.push({ id, a, tw, kr });
  }
  const cn = simplified(areas.map((x) => x.tw || x.a.name));
  areas.forEach((x, i) => (x.cn = cn[i]));
  // the town first, as the other acts have it
  areas.sort((x, y) => Number(y.a.town) - Number(x.a.town));
  for (const { id, a, tw, kr, cn } of areas) {
    const name = { en: a.name };
    if (tw && tw !== a.name) Object.assign(name, { "zh-rTW": tw, "zh-rCN": cn });
    if (kr && kr !== a.name) name["ko-KR"] = kr;
    data.areas[id] = { act, level: a.level, town: a.town, wp: a.wp, name };
  }
  const entry = { act, areas: areas.map((x) => x.id) };
  const at = data.acts.findIndex((x) => x.act === act);
  if (at >= 0) data.acts[at] = entry;
  else data.acts.splice(data.acts.findIndex((x) => !/^\d+$/.test(x.act)), 0, entry);
  console.log(`Act ${act}: ${areas.length} areas (${areas.map((x) => x.id).join(", ")})`);
}
writeFileSync(FILE, JSON.stringify(data));
