// What the game's data says of all the build guides name (guides/poe1/*.json, guides/poe2/*.json): their gems, passives, uniques, bases
// and the trade site's stats, read from Path of Building's own files into src/leveling/data/builds-ref.json. Run it when a
// guide names something new, or when a league changes the data. It stops at a name the game does not have, and at an author's
// tree (a stage's `tree`) that is not one: a passive that is not there, or that nothing leads to.
//
//   bun scripts/leveling-builds.mjs "<Path of Building Community>" "<Path of Building Community-PoE2>"
//   … check   compares only, as the test does
import { existsSync, readdirSync, readFileSync, writeFileSync } from "node:fs";
import { join } from "node:path";
import { CLUSTER, faultsOf, namesOf, notesOf, shownIn, SLOT_BASES, treeOf, VARIANTS } from "../src/leveling/core/builds.ts";
import { luaTable } from "./lua-table.mjs";

const root = join(import.meta.dir, "..");
const OUT = join(root, "src/leveling/data/builds-ref.json");
const GUIDES = join(root, "guides");

/** Every guide and its file in guides/: `poe1/juggernaut-boneshatter.json` is the guide `poe1-juggernaut-boneshatter`. */
export const guides = () =>
  ["poe1", "poe2"].flatMap((game) =>
    readdirSync(join(GUIDES, game))
      .filter((f) => f.endsWith(".json"))
      .sort()
      .map((f) => {
        const build = JSON.parse(readFileSync(join(GUIDES, game, f), "utf8"));
        const id = `${game}-${f.slice(0, -".json".length)}`;
        if (build.id !== id || build.game !== game) throw new Error(`guides/${game}/${f}: its "id" has to be "${id}" and its "game" "${game}"`);
        return { file: `${game}/${f}`, build };
      }),
  );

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
/** Whether a line of a unique is of it as it drops now: of its last variant. */
function isNow(rows) {
  const nowOf = (kind) => {
    const all = rows.filter((l) => l.startsWith(`${kind}:`));
    return String(all.findIndex((l) => l === `${kind}: Current`) + 1 || all.length);
  };
  const now = { variant: nowOf("Variant"), version: nowOf("Version") };
  return (l) => [...l.matchAll(/\{(variant|version):([\d,]+)\}/g)].every(([, kind, of]) => of.split(",").includes(now[kind]));
}
/** The stats of a unique as it drops now. */
function modsOf(rows) {
  return rows
    .filter((l) => !ABOUT.test(l))
    .filter(isNow(rows))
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
      const [name, ...about] = block.split("]]")[0].trim().split("\n").map((l) => l.trim());
      // one made on another base since: each base says of which variant
      const many = /^\{(variant|version):/.test(about[0] ?? "") ? about.findIndex((l) => !/^\{(variant|version):/.test(l)) : 0;
      const base = many > 0 ? about.slice(0, many).find(isNow(about))?.replace(/\{[^}]*\}/g, "") : about[0];
      const rest = about.slice(Math.max(many, 1));
      const level = rest.map((l) => /^Requires Level (\d+)/.exec(l)?.[1]).find(Boolean);
      if (name && base) out[name] = { base, level: level ? Number(level) : null, mods: modsOf(rest) };
    }
  }
  return out;
}

/** Where each kind of item of Path of Building's goes; any other is a weapon. */
const PLACE = { Helmet: "helmet", "Body Armour": "body", Gloves: "gloves", Boots: "boots", Belt: "belt", Amulet: "amulet", Ring: "ring", Quiver: "offhand", Shield: "offhand", Focus: "offhand", Flask: "flask", Charm: "charm", Jewel: "jewel" };

/** The bases of Data/Bases by name, with the level they are worn at, the place they go to and the skills they give. */
function basesOf(dir) {
  const out = {};
  for (const f of readdirSync(join(dir, "Data/Bases"))) {
    if (!f.endsWith(".lua")) continue;
    for (const block of readFileSync(join(dir, "Data/Bases", f), "utf8").replaceAll("\r", "").split('\nitemBases["').slice(1)) {
      const name = /^\tname = "([^"]+)"/m.exec(block)?.[1] ?? block.slice(0, block.indexOf('"'));
      out[name] ??= { level: Number(/\breq = \{[^}]*?\blevel = (\d+)/.exec(block)?.[1] ?? 1), at: PLACE[/^\ttype = "([^"]+)"/m.exec(block)?.[1]] ?? "weapon", grants: [...block.matchAll(/Grants Skill: (?:Level \S+ )?([^"\\]+)/g)].map((m) => m[1]), implicit: (/^\timplicit = "([^"]*)"/m.exec(block)?.[1] ?? "").split("\\n") };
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
 * one's own passives in place of the tree's; `locked`: with those another passive has to unlock. */
export function mapOf(game, tree, ascendancy, locked) {
  const { orbitRadii, skillsPerOrbit, orbitAnglesByOrbit } = tree.constants;
  const angle = (orbit, i) => (orbitAnglesByOrbit ? orbitAnglesByOrbit[orbit][i] : ((ANGLES[skillsPerOrbit[orbit]]?.[i] ?? (360 * i) / skillsPerOrbit[orbit]) * Math.PI) / 180);
  const nodes = new Map();
  const starts = {};
  const links = [];
  for (const n of Object.values(tree.nodes)) {
    // Path of Exile 2's groups are counted from 1
    const g = n && (game === "poe2" && Array.isArray(tree.groups) ? tree.groups[n.group - 1] : tree.groups[n.group]);
    if (!g || n.skill == null || (n.ascendancyName || undefined) !== ascendancy || n.isMastery || n.isOnlyImage || n.isProxy || (n.unlockConstraint && !locked)) continue;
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
export const seenBy = (n, cls) => ({ ...n, ...(n.options?.[cls] ?? {}) });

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

/** A guide's way through the tree as its author took it (`Stage.tree`): what differs from each stage to the next. In both
 * variants the same. */
function takenIn(b, map, passives, masteryOf, { isMastery, isCluster }, miss) {
  const start = map.starts[b.class];
  const [taken, refunded, masteries, sets] = [{}, {}, {}, {}];
  const clusters = {};
  /** The effect each mastery has now. */
  const chosen = new Map();
  let [last, lastSets] = [new Set(), [new Set(), new Set()]];
  const drawn = new Set([start]);
  /** Those of `ids` nothing leads to from `had`, whatever the order they are in: a refund may leave one before its neighbour. */
  const cutOff = (ids, had) => {
    const [seen, left] = [new Set([start, ...had]), new Set(ids)];
    for (let more = true; more && left.size; ) {
      more = false;
      for (const id of [...left]) {
        if (![...map.nodes.get(id).to].some((o) => seen.has(o))) continue;
        seen.add(id);
        left.delete(id);
        more = true;
      }
    }
    return [...left];
  };
  for (const s of b.stages) {
    const t = treeOf(s.tree);
    const lists = [t.nodes, ...(t.sets ?? [[], []])];
    const known = lists.map((list) => list.filter((id) => {
      if (isMastery(id) || isCluster(id)) return false;
      const n = map.nodes.get(id);
      if (!n) miss("tree", `${s.id}: ${id}`, "no passive of the tree has this id (the ascendancy's are left out)");
      else if (n.start) miss("tree", `${s.id}: ${id}`, "a class's start: leave it out");
      return n && !n.start;
    }));
    if (new Set(lists[0]).size !== lists[0].length) miss("tree", s.id, "a passive twice");
    const nodes = new Set(known[0]);
    const own = known.slice(1).map((list) => new Set(list.filter((id) => !nodes.has(id))));
    if (own.some((x, i) => x.size !== known[i + 1].length)) miss("tree", s.id, "a passive of a weapon set is among those of both");
    const apart = new Set(t.apart ?? []);
    for (const id of [...Object.values(t.attributes ?? {}).flat(), ...apart]) if (!known.some((list) => list.includes(id))) miss("tree", `${s.id}: ${id}`, 'in "attributes" or "apart", not taken');
    // the whole of it holds together; a jewel socket is both sets', by the way of one
    const cut = new Set(cutOff([...nodes, ...own[0], ...own[1]], []).filter((id) => nodes.has(id)));
    for (const x of own) for (const id of cutOff(x, nodes)) cut.add(id);
    for (const id of cut) if (!apart.has(id)) miss("tree", `${s.id}: ${map.nodes.get(id).name} (${id})`, 'nothing the character has leads to it; one a jewel gives is listed in "apart"');
    const gone = [...last].filter((id) => !nodes.has(id));
    // in the author's own order
    const now = [...nodes].filter((id) => !last.has(id));
    const held = own.map((x) => [...x]);
    for (const id of [...nodes, ...held.flat()]) drawn.add(id);
    // what the guide says of it: the named are taken here, the refunded gone
    const spent = new Set(lists[0].filter(isMastery));
    const freed = [...chosen.keys()].some((id) => !spent.has(id));
    const said = new Set();
    for (const p of s.passives) {
      const [has, was] = p.set ? [own[p.set - 1], lastSets[p.set - 1]] : [nodes, last];
      for (const n of p.anoint ? [] : p.names) if (!has.has(passives[n].node)) miss("passive", n, `named in ${s.id}, not in its tree${p.set ? ` of weapon set ${p.set}` : ""}`);
        // one kept is named again for its mastery, taken, changed or refunded
        else if (was.has(passives[n].node) && !p.masteries?.length && !freed) miss("passive", n, `named in ${s.id}, taken in a stage before`);
      for (const n of p.drop ?? []) if (has.has(passives[n].node) || !was.has(passives[n].node)) miss("passive", n, `refunded in ${s.id}, not so in its tree`);
      for (const m of p.masteries ?? []) {
        const found = masteryOf(m.of, m.stat);
        if (!found) miss("mastery", `${m.of}: ${m.stat}`, "not of its group");
        else {
          if (said.has(found[0])) miss("mastery", `${m.of}: ${m.stat}`, `its mastery has another effect in ${s.id}`);
          said.add(found[0]);
          // another effect in place of the one it had, or none before; last, so the stage's own are the last
          chosen.delete(found[0]);
          chosen.set(...found);
        }
      }
    }
    // a mastery is said with its effect, which a passive's id does not tell
    for (const id of said) if (!spent.has(id)) miss("mastery", `${s.id}: ${id}`, 'said in "masteries", not in the tree');
    for (const id of [...chosen.keys()]) if (!spent.has(id)) chosen.delete(id);
    for (const id of spent) if (!chosen.has(id)) miss("mastery", `${s.id}: ${id}`, 'in the tree, its effect not said in "masteries"');
    if (lists[0].some(isCluster)) clusters[s.id] = lists[0].filter(isCluster);
    taken[s.id] = now;
    if (gone.length) refunded[s.id] = gone;
    if (held.some((h) => h.length)) sets[s.id] = held;
    if (chosen.size) masteries[s.id] = [...chosen];
    [last, lastSets] = [nodes, own];
  }
  const both = (x) => Object.fromEntries(VARIANTS.map((v) => [v, x]));
  return { drawn, taken: both(taken), refunded: both(refunded), masteries: both(masteries), sets: both(sets), clusters };
}

/** A guide's way through the tree with no author's: the shortest to what it names. What each stage adds in each variant, in order. */
function shortestIn(b, map, passives, masteryOf, miss) {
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
  return { drawn, taken, refunded, masteries, sets };
}

/** A guide's way through the tree and its ascendancy; the places of its passives, and the ones around. */
function routeOf(b, map, own, passives, masteryOf, kinds, miss) {
  const start = map.starts[b.class];
  const { drawn, taken, refunded, masteries, sets, clusters = {} } = b.stages.every((s) => s.tree) ? takenIn(b, map, passives, masteryOf, kinds, miss) : shortestIn(b, map, passives, masteryOf, miss);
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
  return { start, places, edges, around, taken, refunded, masteries, ascended, ...(VARIANTS.some((v) => Object.keys(sets[v]).length) ? { sets } : {}), ...(Object.keys(clusters).length ? { clusters } : {}) };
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
  // an author may have a passive another unlocks: no way of ours goes through one
  const whole = mapOf(game, treeData, undefined, true);
  const masteries = new Set(nodes.filter((n) => n?.isMastery).map((n) => Number(n.skill)));
  // what a cluster jewel adds, and the sockets in one: on no way of the tree
  const clusters = new Set(nodes.filter((n) => n && !n.isMastery && !n.ascendancyName && (n.isProxy || n.expansionJewel?.parent)).map((n) => Number(n.skill)));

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

  /** The sockets of a piece of jewellery, where others have none. */
  const socketsOf = (at, mods) => {
    const n = ["ring", "amulet", "belt"].includes(at) && Number(mods.map((m) => /^Has (\d+) Sockets?$/.exec(m)?.[1]).find(Boolean));
    return n ? { sockets: n } : {};
  };
  // a weapon's own attack, or one a base or a unique gives
  const ofItem = (g) => !g.Tier && (/PlayerDefault/.test(g.gameId) || Object.values(bases).some((x) => x.grants.includes(g.name)) || Object.values(uniques).some((x) => x.mods.some((m) => /^Grants Skill: /.test(m) && m.endsWith(` ${g.name}`))));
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
      out.gems[n] = { id: g.gameId, ...from, color, support, level: level || 1, ...(game === "poe2" ? { tier: g.Tier, ...(g.tags.meta ? { meta: true } : {}), ...(ofItem(g) ? { worn: true } : {}), ...(g.tags.persistent && g.Tier ? { spirit: true } : {}) } : {}), levels: gemLevels(skill.levels), text: skill.text };
    }
    const inTree = new Set(b.stages.flatMap((s) => (s.tree ? [treeOf(s.tree).nodes, ...(treeOf(s.tree).sets ?? [])].flat() : [])));
    for (const n of names.passive) {
      const all = nodes.map((x) => x && seenBy(x, b.class)).filter((x) => x?.name === n && (x.ascendancyName ? x.ascendancyName === b.ascendancy && x.isNotable : (x.isNotable || x.isKeystone) && x.group != null));
      // of two of one name on the tree, the author's, else the one fewer points from the class's start
      const far = new Map(all.map((x) => [x, all.length > 1 && !x.ascendancyName ? (wayTo(map.nodes, new Set([map.starts[b.class]]), Number(x.skill))?.length ?? Infinity) : 0]));
      const least = Math.min(...far.values());
      const theirs = all.filter((x) => inTree.has(Number(x.skill)));
      const own = all.some((x) => x.ascendancyName) ? all : theirs.length ? theirs : all.filter((x) => far.get(x) === least);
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
      else out.uniques[n] = { base: u.base, level: Math.max(u.level ?? 1, bases[u.base].level), at: bases[u.base].at, mods: u.mods, ...socketsOf(bases[u.base].at, [...u.mods, ...bases[u.base].implicit]) };
    }
    for (const n of [...names.base, ...Object.values(SLOT_BASES[game])]) {
      if (!bases[n]) miss("base", n);
      else out.bases[n] = { level: bases[n].level, at: bases[n].at, ...socketsOf(bases[n].at, bases[n].implicit) };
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
    if (missing.length === before) out.routes[b.id] = routeOf(b, inTree.size ? whole : map, mapOf(game, treeData, b.ascendancy), out.passives, masteryOf, { isMastery: (id) => masteries.has(id), isCluster: (id) => id >= CLUSTER || clusters.has(id) }, miss);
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
    // of the ascendancy only what gives points to spend in the tree
    for (const id of new Set(Object.values(r.ascended).flat())) {
      const said = lines(nodes.find((x) => Number(x?.skill) === id).stats);
      if (!named.has(id) && said.some((l) => /^Grants \d+ Passive Skill Points?$/.test(l))) r.way[id] = { stats: said };
    }
  }
  if (game === "poe2") {
    const own = new Map(nodes.filter((n) => n?.stringId).map((n) => [Number(n.skill), n.stringId]));
    const taken = Object.values(out.routes).flatMap((r) => [...VARIANTS.flatMap((v) => [...Object.values(r.taken[v]), ...Object.values(r.sets?.[v] ?? {}).flat()]), ...Object.values(r.ascended)].flat());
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
  const terms = JSON.parse(readFileSync(join(root, "guides/terms.json"), "utf8"));
  let bad = 0;
  for (const { build } of guides()) for (const n of notesOf(build, refs[build.game], JSON.parse(readFileSync(join(root, `src/leveling/data/${build.game}.json`), "utf8")))) console.error(`note: ${n}`);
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
