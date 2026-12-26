// What the game's data says of all the build guides name (src/leveling/builds/*.json): their gems, passives, uniques, bases
// and the trade site's stats, read from Path of Building's own files into src/leveling/data/builds-ref.json. Run it when a
// guide names something new, or when a league changes the data. It stops at a name the game does not have.
//
//   bun scripts/leveling-builds.mjs "<Path of Building Community>" "<Path of Building Community-PoE2>"
//   … check   compares only, as the test does
import { existsSync, readdirSync, readFileSync, writeFileSync } from "node:fs";
import { join } from "node:path";
import { faultsOf, namesOf } from "../src/leveling/core/builds.ts";
import { luaTable } from "./lua-table.mjs";

const root = join(import.meta.dir, "..");
const OUT = join(root, "src/leveling/data/builds-ref.json");
const BUILDS = join(root, "src/leveling/builds");

export const guides = () =>
  readdirSync(BUILDS)
    .filter((f) => f.endsWith(".json"))
    .sort()
    .map((f) => ({ file: f, build: JSON.parse(readFileSync(join(BUILDS, f), "utf8")) }));

const lines = (x) => (Array.isArray(x) ? x : Object.values(x ?? {})).flatMap((s) => String(s).split("\n"));

/** The skills of a Path of Building's Data/Skills by id: what they do, and the level each gem level asks for. */
function skillsOf(dir) {
  const out = {};
  for (const f of readdirSync(join(dir, "Data/Skills"))) {
    if (!f.endsWith(".lua")) continue;
    for (const block of readFileSync(join(dir, "Data/Skills", f), "utf8").replaceAll("\r", "").split('\nskills["').slice(1)) {
      const levels = block.split(/\n\t+levels = \{/)[1] ?? "";
      out[block.slice(0, block.indexOf('"'))] = {
        text: JSON.parse(`"${/^\tdescription = "((?:[^"\\]|\\.)*)"/m.exec(block)?.[1] ?? ""}"`),
        levels: Object.fromEntries([...levels.matchAll(/^\t+\[(\d+)\] = \{.*?levelRequirement = (\d+)/gm)].map((m) => [m[1], Number(m[2])])),
      };
    }
  }
  return out;
}

/** The uniques of Data/Uniques by name, with their base and the level their text asks for. */
function uniquesOf(dir) {
  const out = {};
  for (const f of readdirSync(join(dir, "Data/Uniques"), { recursive: true })) {
    if (!String(f).endsWith(".lua")) continue;
    for (const block of readFileSync(join(dir, "Data/Uniques", String(f)), "utf8").replaceAll("\r", "").split("[[").slice(1)) {
      const [name, base, ...rest] = block.split("]]")[0].trim().split("\n");
      const level = rest.map((l) => /^Requires Level (\d+)/.exec(l)?.[1]).find(Boolean);
      if (name && base) out[name] = { base, level: level ? Number(level) : null };
    }
  }
  return out;
}

/** The bases of Data/Bases by name, with the level they are worn at. */
function basesOf(dir) {
  const out = {};
  for (const f of readdirSync(join(dir, "Data/Bases"))) {
    if (!f.endsWith(".lua")) continue;
    for (const block of readFileSync(join(dir, "Data/Bases", f), "utf8").replaceAll("\r", "").split('\nitemBases["').slice(1)) {
      const name = /^\tname = "([^"]+)"/m.exec(block)?.[1] ?? block.slice(0, block.indexOf('"'));
      out[name] ??= { level: Number(/\breq = \{[^}]*?\blevel = (\d+)/.exec(block)?.[1] ?? 1) };
    }
  }
  return out;
}

function refOf(game, dir, builds) {
  const missing = [];
  const pob = /<Version[^>]*number="([^"]+)"/.exec(readFileSync(join(dir, "manifest.xml"), "utf8"))[1];
  const version = (v) => v.split("_").map(Number);
  const tree = readdirSync(join(dir, "TreeData"))
    .filter((v) => /^\d+_\d+$/.test(v) && existsSync(join(dir, "TreeData", v, "tree.lua")))
    .sort((a, b) => version(a)[0] - version(b)[0] || version(a)[1] - version(b)[1])
    .at(-1);
  const read = (f) => readFileSync(join(dir, f), "utf8");
  const gems = Object.values(luaTable(read("Data/Gems.lua")));
  const nodes = Object.values((game === "poe2" ? JSON.parse(read(`TreeData/${tree}/tree.json`)) : luaTable(read(`TreeData/${tree}/tree.lua`))).nodes);
  const [skills, uniques, bases] = [skillsOf(dir), uniquesOf(dir), basesOf(dir)];
  const stats = new Map();
  for (const g of luaTable(read("Data/TradeSiteStats.lua"))) for (const e of g.entries) stats.set(`${e.type}|${e.text}`, [...(stats.get(`${e.type}|${e.text}`) ?? []), e.id]);

  const out = { pob, tree, gems: {}, passives: {}, uniques: {}, bases: {}, stats: {} };
  for (const b of builds) {
    const names = namesOf(b);
    const miss = (kind, name, why = "not in the game's data") => missing.push(`${b.id}: ${kind} ${name}: ${why}`);
    for (const n of names.gem) {
      const g = gems.find((x) => x.name === n);
      const skill = g && skills[g.grantedEffectId];
      if (!skill) {
        miss("gem", n);
        continue;
      }
      const most = Math.max(g.reqStr, g.reqDex, g.reqInt);
      const color = most === 0 ? "white" : g.reqStr === most ? "str" : g.reqDex === most ? "dex" : "int";
      const support = !!g.tags.support;
      // Path of Exile 2 keeps a skill gem's level by its tier; its supports have a tier only
      const level = game === "poe1" ? skill.levels[1] : support ? 1 : (skill.levels[g.Tier] ?? 1);
      out.gems[n] = { id: g.gameId, color, support, level: level || 1, ...(game === "poe2" ? { tier: g.Tier, ...(g.tags.persistent && g.Tier ? { spirit: true } : {}) } : {}), text: skill.text };
    }
    for (const n of names.passive) {
      const own = nodes.filter((x) => x?.name === n && (x.ascendancyName ? x.ascendancyName === b.ascendancy && x.isNotable : (x.isNotable || x.isKeystone) && x.group != null));
      if (own.length !== 1) {
        miss("passive", n, own.length ? "the tree and the ascendancy both have one" : undefined);
        continue;
      }
      const [x] = own;
      out.passives[n] = { kind: x.ascendancyName ? "ascendancy" : x.isKeystone ? "keystone" : "notable", icon: x.icon, stats: lines(x.stats) };
    }
    for (const n of names.unique) {
      const u = uniques[n];
      if (!u || !bases[u.base]) miss("unique", n);
      else out.uniques[n] = { base: u.base, level: Math.max(u.level ?? 1, bases[u.base].level) };
    }
    for (const n of names.base) {
      if (!bases[n]) miss("base", n);
      else out.bases[n] = bases[n];
    }
    for (const n of names.stat) {
      const ids = stats.get(n) ?? [];
      if (ids.length !== 1) miss("stat", n, ids.length ? "several of the trade site's stats read so" : undefined);
      else out.stats[n] = ids[0];
    }
  }
  if (missing.length) throw new Error(missing.join("\n"));
  for (const k of ["gems", "passives", "uniques", "bases", "stats"]) out[k] = Object.fromEntries(Object.entries(out[k]).sort(([a], [b]) => (a < b ? -1 : 1)));
  return out;
}

/** builds-ref.json as Path of Building's files in `dirs` ({ poe1, poe2 }) make it. */
export function makeRefs(dirs) {
  const all = guides().map((g) => g.build);
  return Object.fromEntries(["poe1", "poe2"].map((game) => [game, refOf(game, dirs[game], all.filter((b) => b.game === game))]));
}

if (import.meta.main) {
  const [poe1, poe2, mode] = process.argv.slice(2);
  if (!poe1 || !poe2) {
    console.error('bun scripts/leveling-builds.mjs "<Path of Building Community>" "<Path of Building Community-PoE2>" [check]');
    process.exit(1);
  }
  const refs = makeRefs({ poe1, poe2 });
  const json = `${JSON.stringify(refs, null, 1)}\n`;
  if (mode === "check") {
    if (json !== readFileSync(OUT, "utf8").replaceAll("\r", "")) throw new Error("builds-ref.json is not what Path of Building's data makes: run this script");
  } else writeFileSync(OUT, json);
  let bad = 0;
  for (const { build } of guides()) {
    const campaign = JSON.parse(readFileSync(join(root, `src/leveling/data/${build.game}.json`), "utf8"));
    for (const f of faultsOf(build, refs[build.game], campaign)) {
      console.error(f);
      bad++;
    }
  }
  console.log(`${guides().length} guides, ${bad} faults; Path of Building ${refs.poe1.pob} and ${refs.poe2.pob} (Path of Exile 2)`);
  if (bad) process.exit(1);
}
