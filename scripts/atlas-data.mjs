// Writes the Atlas passive tree for the Atlas Tree tool (src/atlas):
// - src/atlas/data/atlas.json: the tree from Grinding Gear Games' own export (https://github.com/grindinggear/atlastree-export):
//   each node placed (its group, orbit and place on it, as the official site and Path of Building place a tree's
//   nodes), its name, stats and kind, the connections (lines, and arcs of an orbit), and the art: the official
//   site's sprite sheets on web.poecdn.com and where each node's icon is in them.
// - trs/<language>/atlas/atlas.csv: the nodes' words in the official sites of the other realms, which have the same
//   tree with the same node ids: Tencent's (Simplified Chinese), Taiwan's (Traditional Chinese) and Kakao's (Korean).
//   Rows are `English,translation`, as in the rest of trs/, so they can be edited and reach installed POBTs with the
//   translations between releases.
// Run again when a league changes the Atlas tree:
//   node scripts/atlas-data.mjs [<git ref of atlastree-export>]
import { mkdirSync, writeFileSync } from "node:fs";

const REF = process.argv[2] ?? "master";
const EXPORT = `https://raw.githubusercontent.com/grindinggear/atlastree-export/${REF}/data.json`;
const UA = "Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/120.0 Safari/537.36";
const REALMS = [
  { language: "zh-rCN", url: "https://poe.game.qq.com/fullscreen-atlas-skill-tree" },
  { language: "zh-rTW", url: "https://pathofexile.tw/fullscreen-atlas-skill-tree" },
  { language: "ko-KR", url: "https://poe.kakaogames.com/fullscreen-atlas-skill-tree" },
];
/** The zoom level of the sprite sheets used: 0.3835 of the tree's units (the official site's second largest). */
const ZOOM = "0.3835";

async function get(url) {
  const res = await fetch(url, { headers: { "User-Agent": UA } });
  if (!res.ok) throw new Error(`${url}: HTTP ${res.status}`);
  return res.text();
}

/** The tree a realm's page holds (`var passiveSkillTreeData = {…}`). */
async function realmTree(url) {
  const page = await get(url);
  const at = page.indexOf("passiveSkillTreeData");
  if (at < 0) throw new Error(`${url}: no passiveSkillTreeData`);
  const start = page.indexOf("{", at);
  // the object ends where its braces balance (strings may hold braces)
  let depth = 0;
  let inString = false;
  for (let i = start; i < page.length; i++) {
    const c = page[i];
    if (inString) {
      if (c === "\\") i++;
      else if (c === '"') inString = false;
    } else if (c === '"') inString = true;
    else if (c === "{") depth++;
    else if (c === "}" && --depth === 0) return JSON.parse(page.slice(start, i + 1));
  }
  throw new Error(`${url}: passiveSkillTreeData does not end`);
}

const data = JSON.parse(await get(EXPORT));
const { orbitRadii, skillsPerOrbit } = data.constants;

// The angles of the nodes on an orbit (PassiveTree:CalcOrbitAngles): the orbits of 16 and 40 have the official
// tree's own, others are spaced evenly.
function orbitAngles(count) {
  let degrees;
  if (count === 16) degrees = [0, 30, 45, 60, 90, 120, 135, 150, 180, 210, 225, 240, 270, 300, 315, 330];
  else if (count === 40) {
    degrees = [0, 10, 20, 30, 40, 45, 50, 60, 70, 80, 90, 100, 110, 120, 130, 135, 140, 150, 160, 170, 180, 190, 200, 210,
      220, 225, 230, 240, 250, 260, 270, 280, 290, 300, 310, 315, 320, 330, 340, 350];
  } else degrees = Array.from({ length: count }, (_, i) => (360 * i) / count);
  return degrees.map((d) => (d * Math.PI) / 180);
}
const angles = skillsPerOrbit.map(orbitAngles);

const round = (v) => Math.round(v * 100) / 100;
/** A text without the official site's links: "[Thread|Threads]" shows as "Threads", "[Map]" as "Map". */
const plain = (s) => s.replace(/\[([^\]|]+)\|([^\]]+)\]/g, "$2").replace(/\[([^\]|]+)\]/g, "$1");
const plainAll = (list) => list?.map(plain);
const start = Number(data.nodes.root.out[0]);

// art: the sprite sheets (at one zoom), and each sprite as [sheet, x, y, w, h]
const sheets = [];
const sprites = {};
function sheetOf(url) {
  let i = sheets.indexOf(url);
  if (i < 0) i = sheets.push(url) - 1;
  return i;
}
function addSprites(kind, prefix = "") {
  const at = data.sprites[kind]?.[ZOOM] ?? data.sprites[kind]?.["1"];
  if (!at) throw new Error(`no ${kind} sprites`);
  const sheet = sheetOf(at.filename);
  for (const [name, c] of Object.entries(at.coords)) sprites[`${prefix}${name}`] = [sheet, c.x, c.y, c.w, c.h];
}
for (const kind of ["frame", "groupBackground", "startNode", "line"]) addSprites(kind);
addSprites("mastery", "mastery:");
// icons: the active sheet; the inactive one has them in the same places
for (const kind of ["normalActive", "notableActive", "keystoneActive", "wormholeActive"]) addSprites(kind, "on:");
const inactive = sheetOf(data.sprites.normalInactive[ZOOM].filename);
const active = sheetOf(data.sprites.normalActive[ZOOM].filename);

const nodes = [];
const placed = new Map();
for (const [key, n] of Object.entries(data.nodes)) {
  if (key === "root") continue;
  const group = data.groups[n.group];
  if (!group) continue;
  const r = orbitRadii[n.orbit] ?? 0;
  const a = angles[n.orbit]?.[n.orbitIndex] ?? 0;
  const x = round(group.x + Math.sin(a) * r);
  const y = round(group.y - Math.cos(a) * r);
  const kind =
    n.skill === start ? "start"
    : n.isMastery ? "mastery"
    : n.isKeystone ? "keystone"
    : n.isWormhole ? "wormhole"
    : n.isNotable ? "notable"
    : "normal";
  const node = { id: n.skill, kind, x, y, name: n.name, stats: plainAll(n.stats) ?? [] };
  if (n.icon) node.icon = n.icon;
  if (n.flavourText?.length) node.flavour = plainAll(n.flavourText);
  if (n.reminderText?.length) node.reminder = plainAll(n.reminderText);
  if (n.variantEffects?.length) node.variants = n.variantEffects.map((v) => ({ effect: v.effect, stats: plainAll(v.stats) }));
  nodes.push(node);
  placed.set(String(n.skill), { node, group: n.group, orbit: n.orbit, raw: n });
}

// connections: each pair once; an arc where both nodes are on the same orbit of a group, or where the export gives
// the orbit the connection follows (its centre); none from or to a mastery; wormholes are joined by no line
const edges = [];
const seen = new Set();
for (const { node: a, group, orbit, raw } of placed.values()) {
  for (const to of [...(raw.out ?? []), ...(raw.in ?? [])]) {
    const other = placed.get(to);
    if (!other) continue;
    const b = other.node;
    const key = a.id < b.id ? `${a.id}:${b.id}` : `${b.id}:${a.id}`;
    if (seen.has(key)) continue;
    seen.add(key);
    if (a.kind === "mastery" || b.kind === "mastery") continue;
    const edge = [a.id, b.id];
    const given = [...(raw.connections ?? []).filter((c) => c.to === to), ...(other.raw.connections ?? []).filter((c) => c.to === String(a.id))][0];
    if (given && given.orbit) {
      // the radius is the nodes' distance from the given centre (the export's orbit numbers it one off)
      const r = (Math.hypot(a.x - given.orbitX, a.y - given.orbitY) + Math.hypot(b.x - given.orbitX, b.y - given.orbitY)) / 2;
      edge.push(round(given.orbitX), round(given.orbitY), round(r));
    } else if (group === other.group && orbit === other.orbit && orbit > 0) {
      const g = data.groups[group];
      edge.push(round(g.x), round(g.y), orbitRadii[orbit]);
    }
    if (a.kind === "wormhole" && b.kind === "wormhole") edge.push(-1);
    edges.push(edge);
  }
}

const groups = Object.values(data.groups)
  .filter((g) => g.background)
  .map((g) => [round(g.x + (g.background.offsetX ?? 0)), round(g.y + (g.background.offsetY ?? 0)), g.background.image, g.background.isHalfImage || /^PSGroupBackground3/.test(g.background.image) ? 1 : 0]);

const tree = {
  source: `grindinggear/atlastree-export@${REF}`,
  points: data.points.totalPoints,
  start,
  // the nodes' extent (the export's min and max are not the nodes')
  bounds: [
    Math.min(...nodes.map((n) => n.x)) - 300,
    Math.min(...nodes.map((n) => n.y)) - 300,
    Math.max(...nodes.map((n) => n.x)) + 300,
    Math.max(...nodes.map((n) => n.y)) + 300,
  ].map(round),
  zoom: Number(ZOOM),
  art: { sheets, active, inactive, sprites },
  groups,
  nodes,
  edges,
};
const out = new URL("../src/atlas/data/atlas.json", import.meta.url);
mkdirSync(new URL(".", out), { recursive: true });
writeFileSync(out, JSON.stringify(tree));
console.log(`atlas.json: ${nodes.length} nodes, ${edges.length} connections, ${groups.length} group backgrounds`);

// the words of the other realms, by node id: a text whose English has as many lines as the translation is one row
const csv = (s) => (/[",\n]/.test(s) ? `"${s.replaceAll('"', '""')}"` : s);
for (const realm of REALMS) {
  let local;
  try {
    local = await realmTree(realm.url);
  } catch (e) {
    console.warn(`${realm.language}: ${e.message}; its translations are left as they are`);
    continue;
  }
  const rows = new Map();
  const add = (en, tr) => {
    en = en && plain(en);
    tr = tr && plain(tr);
    if (!en || !tr || en === tr || rows.has(en)) return;
    rows.set(en, tr);
  };
  // A stat with numbers is a template too ("{0}% increased …"), for the summary, which adds up the nodes' numbers:
  // when the translation has each of the English's numbers once, and they differ.
  const templates = new Map();
  const template = (en, tr) => {
    const nums = en.match(/\d+(?:\.\d+)?/g);
    if (!nums || new Set(nums).size !== nums.length) return;
    let t = tr;
    for (const [i, n] of nums.entries()) {
      const re = new RegExp(`(?<![\\d.])${n.replace(".", "\\.")}(?![\\d.])`, "g");
      if ((t.match(re) ?? []).length !== 1) return;
      t = t.replace(re, `{${i}}`);
    }
    let i = 0;
    const key = en.replace(/\d+(?:\.\d+)?/g, () => `{${i++}}`);
    if (!templates.has(key)) templates.set(key, t);
  };
  const pairs = (en = [], tr = []) => {
    if (en.length !== tr.length) return;
    en.forEach((e, i) => {
      add(e, tr[i]);
      if (e && tr[i]) template(plain(e), plain(tr[i]));
    });
  };
  let missing = 0;
  for (const n of data.nodes ? Object.values(data.nodes) : []) {
    const l = local.nodes?.[String(n.skill)];
    if (!n.skill) continue;
    if (!l) {
      missing++;
      continue;
    }
    add(n.name, l.name);
    pairs(n.stats, l.stats);
    pairs(n.flavourText, l.flavourText);
    pairs(n.reminderText, l.reminderText);
    for (const v of n.variantEffects ?? []) {
      const lv = (l.variantEffects ?? []).find((x) => x.effect === v.effect);
      if (lv) pairs(v.stats, lv.stats);
    }
  }
  const file = new URL(`../trs/${realm.language}/atlas/atlas.csv`, import.meta.url);
  mkdirSync(new URL(".", file), { recursive: true });
  for (const [en, tr] of templates) if (!rows.has(en)) rows.set(en, tr);
  const lines = [...rows].map(([en, tr]) => `${csv(en)},${csv(tr)}`);
  writeFileSync(file, `${lines.join("\n")}\n`);
  console.log(`${realm.language}: ${rows.size} rows${missing ? `, ${missing} nodes the realm has not` : ""}`);
}
