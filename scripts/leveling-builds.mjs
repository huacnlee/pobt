// What the game's data says of all the build guides name (src/leveling/builds/*.json): their gems, passives, uniques, bases
// and the trade site's stats, read from Path of Building's own files into src/leveling/data/builds-ref.json. Run it when a
// guide names something new, or when a league changes the data. It stops at a name the game does not have.
//
//   bun scripts/leveling-builds.mjs "<Path of Building Community>" "<Path of Building Community-PoE2>"
//   … check   compares only, as the test does
import { existsSync, readdirSync, readFileSync, writeFileSync } from "node:fs";
import { join } from "node:path";
import { faultsOf, namesOf, shownIn, SLOT_BASES, VARIANTS } from "../src/leveling/core/builds.ts";
import { luaTable } from "./lua-table.mjs";

const root = join(import.meta.dir, "..");
const OUT = join(root, "src/leveling/data/builds-ref.json");
const BUILDS = join(root, "src/leveling/builds");

export const guides = () =>
  readdirSync(BUILDS)
    .filter((f) => f.endsWith(".json"))
    .sort()
    .map((f) => ({ file: f, build: JSON.parse(readFileSync(join(BUILDS, f), "utf8")) }));

const lines = (x) => (Array.isArray(x) ? x : Object.values(x ?? {})).flatMap((s) => String(s).split(/\r?\n/));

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

/** The character's level each level of a gem asks for, from its first, up to 20. */
const gemLevels = (levels) => {
  const out = [];
  for (let i = 1; i <= 20 && levels[i] !== undefined; i++) out.push(levels[i]);
  return out;
};

/** What a unique's text says of it besides its lines of stats. */
const ABOUT = /^(Variant|Version|League|Requires|Implicits|Source|Sockets|LevelReq|Limited to|Radius|Has Alt Variant.*|Selected.*|Upgrade|Quality|Rarity|Unreleased|Catalyst|Has Variants?)\b.*/;
/** The stats of a unique as it drops now: those of its last variant. */
function modsOf(rows) {
  const nowOf = (kind) => {
    const all = rows.filter((l) => l.startsWith(`${kind}:`));
    return String(all.findIndex((l) => l === `${kind}: Current`) + 1 || all.length);
  };
  const now = { variant: nowOf("Variant"), version: nowOf("Version") };
  return rows
    .filter((l) => !ABOUT.test(l) && [...l.matchAll(/\{(variant|version):([\d,]+)\}/g)].every(([, kind, of]) => of.split(",").includes(now[kind])))
    .map((l) => l.replace(/\{[^}]*\}/g, "").trim())
    .filter(Boolean)
    // a stat written on two lines goes on in small letters
    .reduce((out, l) => (/^[a-z]/.test(l) && out.length ? [...out.slice(0, -1), `${out.at(-1)}\n${l}`] : [...out, l]), []);
}

/** The uniques of Data/Uniques by name, with their base and the level their text asks for. */
function uniquesOf(dir) {
  const out = {};
  for (const f of readdirSync(join(dir, "Data/Uniques"), { recursive: true })) {
    if (!String(f).endsWith(".lua")) continue;
    for (const block of readFileSync(join(dir, "Data/Uniques", String(f)), "utf8").replaceAll("\r", "").split("[[").slice(1)) {
      const [name, base, ...rest] = block.split("]]")[0].trim().split("\n");
      const level = rest.map((l) => /^Requires Level (\d+)/.exec(l)?.[1]).find(Boolean);
      if (name && base) out[name] = { base, level: level ? Number(level) : null, mods: modsOf(rest) };
    }
  }
  return out;
}

/** Where each kind of item of Path of Building's goes; any other is a weapon. */
const PLACE = { Helmet: "helmet", "Body Armour": "body", Gloves: "gloves", Boots: "boots", Belt: "belt", Amulet: "amulet", Ring: "ring", Quiver: "offhand", Shield: "offhand", Focus: "offhand", Flask: "flask", Charm: "charm", Jewel: "jewel" };

/** The bases of Data/Bases by name, with the level they are worn at and the place they go to. */
function basesOf(dir) {
  const out = {};
  for (const f of readdirSync(join(dir, "Data/Bases"))) {
    if (!f.endsWith(".lua")) continue;
    for (const block of readFileSync(join(dir, "Data/Bases", f), "utf8").replaceAll("\r", "").split('\nitemBases["').slice(1)) {
      const name = /^\tname = "([^"]+)"/m.exec(block)?.[1] ?? block.slice(0, block.indexOf('"'));
      out[name] ??= { level: Number(/\breq = \{[^}]*?\blevel = (\d+)/.exec(block)?.[1] ?? 1), at: PLACE[/^\ttype = "([^"]+)"/m.exec(block)?.[1]] ?? "weapon" };
    }
  }
  return out;
}

// ---- the passive tree: where its nodes are, and the shortest ways to what a guide names

/** The angles of an orbit's nodes in Path of Exile's tree (Path of Building's CalcOrbitAngles). */
const ANGLES = {
  16: [0, 30, 45, 60, 90, 120, 135, 150, 180, 210, 225, 240, 270, 300, 315, 330],
  40: [0, 10, 20, 30, 40, 45, 50, 60, 70, 80, 90, 100, 110, 120, 130, 135, 140, 150, 160, 170, 180, 190, 200, 210, 220, 225, 230, 240, 250, 260, 270, 280, 290, 300, 310, 315, 320, 330, 340, 350],
};

/** The tree as a map: each passive's place, kind and neighbours by id, and where each class starts; `ascendancy`: that
 * one's own passives in place of the tree's. */
function mapOf(game, tree, ascendancy) {
  const { orbitRadii, skillsPerOrbit, orbitAnglesByOrbit } = tree.constants;
  const angle = (orbit, i) => (orbitAnglesByOrbit ? orbitAnglesByOrbit[orbit][i] : ((ANGLES[skillsPerOrbit[orbit]]?.[i] ?? (360 * i) / skillsPerOrbit[orbit]) * Math.PI) / 180);
  const nodes = new Map();
  const starts = {};
  const links = [];
  for (const n of Object.values(tree.nodes)) {
    // Path of Exile 2's groups are counted from 1
    const g = n && (game === "poe2" && Array.isArray(tree.groups) ? tree.groups[n.group - 1] : tree.groups[n.group]);
    if (!g || n.skill == null || (n.ascendancyName || undefined) !== ascendancy || n.isMastery || n.isOnlyImage || n.isProxy || n.unlockConstraint) continue;
    const [r, a] = [orbitRadii[n.orbit], angle(n.orbit, n.orbitIndex)];
    const id = Number(n.skill);
    const first = n.classStartIndex != null ? [tree.classes[n.classStartIndex].name] : (n.classesStart ?? []);
    for (const c of first) starts[c] = id;
    if (n.isAscendancyStart) starts[ascendancy] = id;
    nodes.set(id, { id, name: n.name, start: first.length > 0, big: !!(n.isNotable || n.isKeystone), x: Math.round(g.x + Math.sin(a) * r) + 0, y: Math.round(g.y - Math.cos(a) * r) + 0, to: new Set() });
    for (const o of game === "poe2" ? n.connections.map((c) => c.id) : Object.values(n.out ?? {})) links.push([id, Number(o)]);
  }
  for (const [a, b] of links) {
    if (!nodes.has(a) || !nodes.has(b)) continue;
    nodes.get(a).to.add(b);
    nodes.get(b).to.add(a);
  }
  return { nodes, starts };
}

/** A passive as `cls` has it: Path of Exile 2 gives some of them another name and other stats for a class. */
const seenBy = (n, cls) => ({ ...n, ...(n.options?.[cls] ?? {}) });

/** The shortest way from the passives `had` to `goal`, without `had`; other classes' starts are no way through. */
function wayTo(nodes, had, goal) {
  if (had.has(goal)) return [];
  const from = new Map([...had].map((id) => [id, null]));
  const queue = [...had];
  for (const id of queue) {
    for (const next of [...nodes.get(id).to].sort((a, b) => a - b)) {
      if (from.has(next) || nodes.get(next).start) continue;
      from.set(next, id);
      if (next === goal) {
        const way = [];
        for (let at = next; !had.has(at); at = from.get(at)) way.unshift(at);
        return way;
      }
      queue.push(next);
    }
  }
  return null;
}

/** How near a passive that is not taken is to the way, to be drawn beside it. */
const NEAR = { poe1: 620, poe2: 900 };

/** A guide's way through the tree: what each stage adds in each variant, in order; the places, and the ones around. */
function routeOf(b, map, own, passives, masteryOf, miss) {
  const start = map.starts[b.class];
  const [taken, refunded, masteries, sets] = [{}, {}, {}, {}];
  const drawn = new Set([start]);
  for (const v of VARIANTS) {
    const had = new Set([start]);
    const wanted = new Set();
    let chosen = [];
    const ofSet = [new Set(), new Set()];
    sets[v] = {};
    [taken[v], refunded[v], masteries[v]] = [{}, {}, {}];
    for (const s of b.stages) {
      const added = [];
      // what is refunded, with the passives that only led to it
      const drop = shownIn(s.passives, v).filter((p) => !p.set).flatMap((p) => p.drop ?? []);
      const gone = [];
      for (const n of drop) {
        if (!wanted.delete(passives[n].node)) miss("passive", n, `refunded in ${s.id}, not taken before`);
        chosen = chosen.filter((m) => m.of !== n);
      }
      for (let more = drop.length > 0; more; ) {
        const ends = [...had].filter((id) => id !== start && !wanted.has(id) && [...map.nodes.get(id).to].filter((o) => had.has(o)).length < 2);
        for (const id of ends) had.delete(id);
        gone.push(...ends);
        more = ends.length > 0;
      }
      for (const n of drop) if (had.has(passives[n].node)) miss("passive", n, `refunded in ${s.id}, others are reached through it`);
      if (gone.length) refunded[v][s.id] = gone;
      for (const p of shownIn(s.passives, v)) {
        if (p.anoint || p.set) continue;
        for (const n of p.names) {
          wanted.add(passives[n].node);
          const way = wayTo(map.nodes, had, passives[n].node);
          if (!way) miss("passive", n, "no way to it on the tree");
          for (const id of way ?? []) {
            had.add(id);
            drawn.add(id);
            added.push(id);
          }
        }
      }
      taken[v][s.id] = added;
      // each weapon set's own, from what both have
      for (const p of shownIn(s.passives, v).filter((x) => x.set)) {
        for (const n of p.drop ?? []) if (!ofSet[p.set - 1].delete(passives[n].node)) miss("passive", n, `refunded in ${s.id}, not taken before in weapon set ${p.set}`);
        for (const n of p.names) ofSet[p.set - 1].add(passives[n].node);
      }
      const held = ofSet.map((goals) => {
        const all = new Set(had);
        const own = [];
        for (const goal of goals) {
          const way = wayTo(map.nodes, all, goal);
          if (!way) miss("passive", goal, "no way to it on the tree");
          for (const id of way ?? []) {
            all.add(id);
            drawn.add(id);
            own.push(id);
          }
        }
        return own;
      });
      if (held.some((h) => h.length)) sets[v][s.id] = held;
      for (const m of shownIn(s.passives, v).flatMap((p) => p.masteries ?? [])) {
        const found = masteryOf(m.of, m.stat);
        if (!found) miss("mastery", `${m.of}: ${m.stat}`, "not of its group");
        else if (!wanted.has(passives[m.of].node)) miss("mastery", m.of, "its notable is not taken");
        else if (chosen.some((c) => c.at[0] === found[0] || c.at[1] === found[1])) miss("mastery", `${m.of}: ${m.stat}`, "chosen before");
        else chosen.push({ of: m.of, at: found });
      }
      if (chosen.length) masteries[v][s.id] = chosen.map((c) => c.at);
    }
  }
  const at = (id) => map.nodes.get(id);
  const places = Object.fromEntries([...drawn].sort((x, y) => x - y).map((id) => [id, [at(id).x, at(id).y]]));
  const edges = [...drawn].flatMap((id) => [...at(id).to].filter((o) => o > id && drawn.has(o)).map((o) => [id, o]));
  const around = [...map.nodes.values()]
    .filter((n) => !drawn.has(n.id) && !n.start && [...drawn].some((id) => Math.hypot(at(id).x - n.x, at(id).y - n.y) < NEAR[b.game]))
    .map((n) => [n.x, n.y, n.big ? 1 : 0]);
  // the ascendancy: what is refunded goes, with what only led to it
  const ascended = {};
  let wanted = [];
  for (const s of b.stages) {
    for (const a of b.ascend.filter((x) => x.stage === s.id)) wanted = [...wanted.filter((n) => !a.drop?.includes(n)), ...a.names];
    const had = new Set([own.starts[b.ascendancy]]);
    for (const n of wanted) {
      const way = wayTo(own.nodes, had, passives[n].node);
      if (!way) miss("passive", n, "no way to it in the ascendancy");
      for (const id of way ?? []) had.add(id);
    }
    ascended[s.id] = [...had].slice(1);
  }
  return { start, places, edges, around, taken, refunded, masteries, ascended, ...(VARIANTS.some((v) => Object.keys(sets[v]).length) ? { sets } : {}) };
}

/** What Path of Building's files in `dir` hold of all a guide can name. */
export function dataOf(game, dir) {
  const pob = /<Version[^>]*number="([^"]+)"/.exec(readFileSync(join(dir, "manifest.xml"), "utf8"))[1];
  const version = (v) => v.split("_").map(Number);
  const tree = readdirSync(join(dir, "TreeData"))
    .filter((v) => /^\d+_\d+$/.test(v) && existsSync(join(dir, "TreeData", v, "tree.lua")))
    .sort((a, b) => version(a)[0] - version(b)[0] || version(a)[1] - version(b)[1])
    .at(-1);
  const read = (f) => readFileSync(join(dir, f), "utf8");
  const gems = Object.values(luaTable(read("Data/Gems.lua")));
  const treeData = game === "poe2" ? JSON.parse(read(`TreeData/${tree}/tree.json`)) : luaTable(read(`TreeData/${tree}/tree.lua`));
  const [skills, uniques, bases] = [skillsOf(dir), uniquesOf(dir), basesOf(dir)];
  const stats = new Map();
  for (const g of luaTable(read("Data/TradeSiteStats.lua"))) for (const e of g.entries) stats.set(`${e.type}|${e.text}`, [...(stats.get(`${e.type}|${e.text}`) ?? []), e.id]);
  return { pob, tree, treeData, gems, skills, uniques, bases, stats };
}

/** What the game's data `data` says of all `builds` name. It throws at a name the game does not have, unless `collect` is
 * given: that is called with each ({ id, kind, name, why }), and a guide with one has no route. */
export function refOf(game, data, builds, collect) {
  const missing = [];
  const { pob, tree, treeData, gems, skills, uniques, bases, stats } = data;
  const nodes = Object.values(treeData.nodes);
  const map = mapOf(game, treeData);

  /** The mastery of the group a notable is in, with its effect of these stats: their ids. */
  const masteryOf = (name, stat) => {
    const group = nodes.find((x) => x?.name === name && x.isNotable && !x.ascendancyName)?.group;
    for (const m of nodes.filter((x) => x?.isMastery && x.group === group)) {
      const effect = Object.values(m.masteryEffects ?? {}).find((e) => lines(e.stats).join(" / ") === stat);
      if (effect) return [Number(m.skill), Number(effect.effect)];
    }
    return null;
  };

  const campaign = JSON.parse(readFileSync(join(root, `src/leveling/data/${game}.json`), "utf8"));
  const TRANSFIGURED = /Alt[XYZ]$/;
  /** A Path of Exile gem's id in the campaign's offers, which keep the id a gem had before it was made anew. */
  const offered = (g) => (!TRANSFIGURED.test(g.variantId) ? [g.gameId, g.gameId.replace("/SkillGemNew", "/SkillGem")].find((id) => campaign.gems?.[id]) : undefined);

  const out = { pob, tree, gems: {}, passives: {}, uniques: {}, bases: {}, stats: {}, classes: {}, routes: {} };
  for (const b of builds) {
    const names = namesOf(b);
    const before = missing.length;
    const miss = (kind, name, why = "not in the game's data") => {
      missing.push(`${b.id}: ${kind} ${name}: ${why}`);
      collect?.({ id: b.id, kind, name, why });
    };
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
      const from = game === "poe2" ? {} : { ...(offered(g) ? { offered: offered(g) } : {}), ...(TRANSFIGURED.test(g.variantId) ? { transfigured: true } : {}) };
      out.gems[n] = { id: g.gameId, ...from, color, support, level: level || 1, ...(game === "poe2" ? { tier: g.Tier, ...(g.tags.meta ? { meta: true } : {}), ...(g.tags.persistent && g.Tier ? { spirit: true } : {}) } : {}), levels: gemLevels(skill.levels), text: skill.text };
    }
    for (const n of names.passive) {
      const all = nodes.map((x) => x && seenBy(x, b.class)).filter((x) => x?.name === n && (x.ascendancyName ? x.ascendancyName === b.ascendancy && x.isNotable : (x.isNotable || x.isKeystone) && x.group != null));
      // of two of one name on the tree, the one fewer points from the class's start
      const far = new Map(all.map((x) => [x, all.length > 1 && !x.ascendancyName ? (wayTo(map.nodes, new Set([map.starts[b.class]]), Number(x.skill))?.length ?? Infinity) : 0]));
      const least = Math.min(...far.values());
      const own = all.some((x) => x.ascendancyName) ? all : all.filter((x) => far.get(x) === least);
      if (own.length !== 1) {
        miss("passive", n, own.length ? "more than one has this name" : undefined);
        continue;
      }
      const [x] = own;
      if (out.passives[n] && (out.passives[n].node !== Number(x.skill) || out.passives[n].stats.join() !== lines(x.stats).join())) miss("passive", n, "another guide's class has another of this name");
      out.passives[n] = { kind: x.ascendancyName ? "ascendancy" : x.isKeystone ? "keystone" : "notable", icon: x.icon, node: Number(x.skill), stats: lines(x.stats) };
    }
    for (const n of names.unique) {
      const u = uniques[n];
      if (!u || !bases[u.base]) miss("unique", n);
      else out.uniques[n] = { base: u.base, level: Math.max(u.level ?? 1, bases[u.base].level), at: bases[u.base].at, mods: u.mods };
    }
    for (const n of [...names.base, ...Object.values(SLOT_BASES[game])]) {
      if (!bases[n]) miss("base", n);
      else out.bases[n] = bases[n];
    }
    for (const n of names.stat) {
      const ids = stats.get(n) ?? [];
      if (ids.length !== 1) miss("stat", n, ids.length ? "several of the trade site's stats read so" : undefined);
      else out.stats[n] = ids[0];
    }
    const cls = treeData.classes.findIndex((c) => c?.name === b.class);
    const ascendancies = treeData.classes[cls]?.ascendancies ?? [];
    const asc = ascendancies.findIndex((a) => a.name === b.ascendancy);
    if (asc < 0) miss("ascendancy", b.ascendancy);
    else out.classes[b.ascendancy] = { class: treeData.classes[cls].integerId ?? cls, ascendancy: asc + 1, id: ascendancies[asc].internalId ?? ascendancies[asc].id };
    if (missing.length === before) out.routes[b.id] = routeOf(b, map, mapOf(game, treeData, b.ascendancy), out.passives, masteryOf, miss);
  }
  // what the passives on the way give
  for (const b of builds) {
    const r = out.routes[b.id];
    if (!r) continue;
    const named = new Set(namesOf(b).passive.map((n) => out.passives[n].node));
    r.way = {};
    for (const id of new Set(VARIANTS.flatMap((v) => [...Object.values(r.taken[v]).flat(), ...Object.values(r.sets?.[v] ?? {}).flat(2)]))) {
      const n = seenBy(nodes.find((x) => Number(x?.skill) === id), b.class);
      if (!named.has(id)) r.way[id] = { ...(n.isNotable || n.isKeystone ? { name: n.name } : {}), stats: lines(n.stats) };
    }
  }
  if (game === "poe2") {
    const own = new Map(nodes.filter((n) => n?.stringId).map((n) => [Number(n.skill), n.stringId]));
    const taken = Object.values(out.routes).flatMap((r) => [...VARIANTS.flatMap((v) => Object.values(r.taken[v])), ...Object.values(r.ascended)].flat());
    out.keys = Object.fromEntries([...new Set(taken)].sort((a, b) => a - b).map((id) => [id, own.get(id)]));
  }
  if (missing.length && !collect) throw new Error(missing.join("\n"));
  for (const k of ["gems", "passives", "uniques", "bases", "stats"]) out[k] = Object.fromEntries(Object.entries(out[k]).sort(([a], [b]) => (a < b ? -1 : 1)));
  return out;
}

/** builds-ref.json as Path of Building's files in `dirs` ({ poe1, poe2 }) make it. */
export function makeRefs(dirs) {
  const all = guides().map((g) => g.build);
  return Object.fromEntries(["poe1", "poe2"].map((game) => [game, refOf(game, dataOf(game, dirs[game]), all.filter((b) => b.game === game))]));
}

/** The file's text: a line per entry, the ways through the trees on one line each. */
export const refsJson = (refs) => {
  const flat = (x, deep) => (deep === 0 || typeof x !== "object" || x === null || Array.isArray(x) ? JSON.stringify(x) : `{\n${Object.entries(x).map(([k, v]) => `${JSON.stringify(k)}: ${flat(v, deep - 1)}`).join(",\n")}\n}`);
  return `${flat(refs, 3)}\n`;
};

if (import.meta.main) {
  const [poe1, poe2, mode] = process.argv.slice(2);
  if (!poe1 || !poe2) {
    console.error('bun scripts/leveling-builds.mjs "<Path of Building Community>" "<Path of Building Community-PoE2>" [check]');
    process.exit(1);
  }
  const refs = makeRefs({ poe1, poe2 });
  const json = refsJson(refs);
  if (mode === "check") {
    if (json !== readFileSync(OUT, "utf8").replaceAll("\r", "")) throw new Error("builds-ref.json is not what Path of Building's data makes: run this script");
  } else writeFileSync(OUT, json);
  const terms = JSON.parse(readFileSync(join(root, "src/leveling/data/terms.json"), "utf8"));
  let bad = 0;
  for (const { build } of guides()) {
    const campaign = JSON.parse(readFileSync(join(root, `src/leveling/data/${build.game}.json`), "utf8"));
    for (const f of faultsOf(build, refs[build.game], campaign, terms)) {
      console.error(f);
      bad++;
    }
  }
  console.log(`${guides().length} guides, ${bad} faults; Path of Building ${refs.poe1.pob} and ${refs.poe2.pob} (Path of Exile 2)`);
  if (bad) process.exit(1);
}
