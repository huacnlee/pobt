// What a league changed for the build guides shipped (src/leveling/builds): per guide and stage, what they name that the new
// Path of Building's data has no more, calls otherwise or asks another level for, ways through the tree that broke or cost
// other points, and the campaign's areas and rewards that changed. It changes no file.
//
//   bun .claude/skills/build-guide/check-league.mjs "<Path of Building Community>" "<Path of Building Community-PoE2>" [--since <commit>] [--guide <id>] [--words]
//
// "Before" is what the repository held at <commit> (HEAD when not said: run it before leveling-builds.mjs writes, or give
// the commit before). Lines: ! breaks the guide, * wants a look, - only worth knowing. Damage numbers are not compared: read those in the patch notes.
import { execFileSync } from "node:child_process";
import { readFileSync } from "node:fs";
import { join } from "node:path";
import { dataOf, guides, refOf } from "../../../scripts/leveling-builds.mjs";
import { behind, faultsOf, gemAct, namesOf, textsOf, VARIANTS } from "../../../src/leveling/core/builds.ts";

const root = join(import.meta.dir, "../../..");
const NONE = { en: "", "zh-rCN": "" };
const BY_NAME = { gem: "gems", passive: "passives", unique: "uniques", base: "bases", stat: "stats" };

/** The stages (and "the guide's head") that name each thing, by `kind:name`. */
export function usesOf(b) {
  const uses = new Map();
  const add = (names, where) => {
    for (const [kind, list] of Object.entries(names)) for (const n of list) uses.set(`${kind}:${n}`, [...(uses.get(`${kind}:${n}`) ?? []), where]);
  };
  const blank = { ...b, icon: b.icon, name: NONE, promise: NONE, summary: NONE, suits: NONE, facts: { difficulty: NONE, cost: NONE, online: NONE }, variants: { start: NONE, rich: NONE }, why: [], strengths: [], weaknesses: [], rotation: [], mechanics: [], ascend: [], compare: [], first: [], unverified: [], credits: [] };
  for (const s of b.stages) {
    const names = namesOf({ ...blank, stages: [s], ascend: b.ascend.filter((a) => a.stage === s.id) });
    const icon = !s.links.some((l) => l.gems.includes(b.icon)) && !JSON.stringify(s).includes(`:${b.icon}}`);
    add(icon ? { ...names, gem: names.gem.filter((g) => g !== b.icon) } : names, s.id);
  }
  add(namesOf({ ...b, stages: [], ascend: [] }), "head");
  return uses;
}

/** What a name that is gone is called now: the same id in the new data under another name. */
function renamed(kind, name, was, data) {
  const old = was[BY_NAME[kind]]?.[name];
  if (!old) return null;
  if (kind === "gem") {
    // Path of Exile's transfigured gems have the id of the gem they are made of
    const same = data.gems.filter((g) => g.gameId === old.id);
    return !old.transfigured && same.length === 1 && same[0].name !== name ? same[0].name : null;
  }
  if (kind === "passive") {
    const n = Object.values(data.treeData.nodes).find((x) => Number(x?.skill) === old.node);
    return n && n.name !== name && (n.isNotable || n.isKeystone) ? n.name : null;
  }
  return null;
}

/** The guide with the renames made and what is gone taken out, so that the rest can be checked. */
function mended(b, gone, names) {
  const to = (kind, n) => (gone.has(`${kind}:${n}`) ? (names.get(`${kind}:${n}`) ?? null) : n);
  const list = (kind, xs) => xs?.map((n) => to(kind, n)).filter((n) => n !== null);
  const text = (x) => JSON.parse(JSON.stringify(x), (_, v) => (typeof v === "string" ? v.replace(/\{(\w+):([^{}]+)\}/g, (all, k, n) => (to(k, n) === null ? n : `{${k}:${to(k, n)}}`)) : v));
  const c = text(b);
  c.icon = to("gem", c.icon) ?? c.stages.flatMap((s) => s.links.flatMap((l) => list("gem", l.gems)))[0];
  for (const r of c.rotation) r.gems = list("gem", r.gems);
  for (const a of c.ascend) [a.names, a.drop] = [list("passive", a.names), list("passive", a.drop)];
  for (const s of c.stages) {
    s.links = s.links.filter((l) => to("gem", l.gems[0]) !== null).map((l) => ({ ...l, gems: list("gem", l.gems) }));
    if (s.main) s.main = s.main.map((m) => ({ ...m, clear: to("gem", m.clear), ...(m.boss ? { boss: to("gem", m.boss) } : {}) })).filter((m) => m.clear && m.boss !== null);
    for (const p of s.passives) {
      [p.names, p.drop] = [list("passive", p.names), list("passive", p.drop)];
      if (p.masteries) p.masteries = p.masteries.filter((m) => to("passive", m.of) !== null).map((m) => ({ ...m, of: to("passive", m.of) }));
    }
    for (const g of s.gear) {
      [g.uniques, g.bases] = [list("unique", g.uniques), list("base", g.bases)];
      if (g.search) {
        g.search.stats = list("stat", g.search.stats);
        g.search.atLeast = Math.min(g.search.atLeast, g.search.stats.length);
        if (!g.search.stats.length) delete g.search;
      }
    }
  }
  return JSON.parse(JSON.stringify(c));
}

const WORDING = "reads differently";
const short = (x) => (Array.isArray(x) ? x.join(" / ") : String(x));

/** What changed in the data of a thing a guide names, each as a line. */
function changesOf(kind, was, now) {
  const out = [];
  const say = (what, a, z) => JSON.stringify(a) !== JSON.stringify(z) && out.push(`${what}: ${short(a ?? "none")} -> ${short(z ?? "none")}`);
  if (kind === "gem") {
    say("level asked for", was.level, now.level);
    if (was.level === now.level) say("tier", was.tier, now.tier);
    if (was.level === now.level && JSON.stringify(was.levels) !== JSON.stringify(now.levels)) out.push("its later gem levels ask for other levels");
    say("takes Spirit", !!was.spirit, !!now.spirit);
    if (was.support !== now.support) out.push(now.support ? "is a support now" : "is a skill now");
    say(WORDING, was.text, now.text);
  } else if (kind === "passive") {
    say("kind", was.kind, now.kind);
    say("stats", was.stats, now.stats);
  } else if (kind === "unique") {
    say("base", was.base, now.base);
    say("level", was.level, now.level);
    if (was.mods) say("mods", was.mods, now.mods);
  } else if (kind === "base") say("level", was.level, now.level);
  return out;
}

const net = (route, v, id) => route.taken[v][id].length - (route.refunded[v][id]?.length ?? 0);

/** The rewards of an area, in English. */
const givesOf = (facts, id) => [...(facts.areas[id]?.points ?? []), ...(facts.areas[id]?.quests ?? [])].map((p) => (typeof p === "string" ? facts.quests?.[p] : p)).flatMap((p) => (p?.gives ?? []).map((g) => `${p.name?.en ?? "a quest"}: ${g.text?.en ?? g.name?.en ?? JSON.stringify(g)}`));

/** The findings of guide `b`: { where, text, weight }; weight 2 breaks the guide, 1 wants a look, 0 is only worth knowing. `was` and `now`:
 * { ref, campaign, facts }, and of `now` the Path of Building's `data` (leveling-builds.mjs' dataOf). */
export function findingsOf(b, was, now, terms) {
  const out = [];
  const uses = usesOf(b);
  const at = (kind, name) => uses.get(`${kind}:${name}`) ?? ["head"];
  const say = (where, weight, text) => out.push(...[where].flat().map((w) => ({ where: w, weight, text })));

  const misses = [];
  refOf(b.game, now.data, [b], (m) => misses.push(m));
  const names = new Map();
  const gone = new Set();
  for (const m of misses.filter((x) => x.kind in BY_NAME || x.kind === "ascendancy")) {
    const key = `${m.kind}:${m.name}`;
    // no route is tried while a name is missing: what is left here is not in the data
    if (gone.has(key)) continue;
    const to = m.why.startsWith("not in") ? renamed(m.kind, m.name, was.ref, now.data) : null;
    if (m.kind === "passive" && /(refunded|named) in|no way to it/.test(m.why)) continue;
    gone.add(key);
    if (to) names.set(key, to);
    if (m.kind === "ascendancy") say("head", 2, `ascendancy ${m.name} is gone`);
    else say(at(m.kind, m.name), 2, to ? `${m.kind} "${m.name}" is called "${to}" now` : `${m.kind} "${m.name}" is gone${m.why.startsWith("not in") ? "" : ` (${m.why})`}`);
  }
  if (misses.some((m) => m.kind === "ascendancy")) return out;

  const c = mended(b, gone, names);
  const rest = [];
  const ref = refOf(b.game, now.data, [c], (m) => rest.push(m));
  for (const m of rest) {
    const stage = m.kind === "tree" ? m.name.split(":")[0] : /(?:refunded|named) in (\S+?),/.exec(m.why)?.[1];
    say(stage ?? at(m.kind === "mastery" ? "passive" : m.kind, m.kind === "mastery" ? m.name.split(":")[0] : m.name), 2, `${m.kind} "${m.name}": ${m.why}`);
  }

  for (const [kind, key] of Object.entries(BY_NAME)) {
    if (kind === "stat") continue;
    for (const n of namesOf(b)[kind]) {
      const before = was.ref[key][n];
      const after = ref[key][names.get(`${kind}:${n}`) ?? n];
      if (before && after) for (const x of changesOf(kind, before, after)) say(at(kind, n), x.startsWith(WORDING) ? 0 : 1, `${kind} "${n}": ${x}`);
    }
  }

  const [r0, r1] = [was.ref.routes[b.id], ref.routes[c.id]];
  if (!r0) say("head", 1, "the guide is newer than what it is compared with");
  if (r0 && r1) {
    for (const s of b.stages) {
      const told = VARIANTS.filter((v) => r0.taken[v]?.[s.id]).map((v) => {
        const [n0, n1] = [net(r0, v, s.id), net(r1, v, s.id)];
        const ids = (r) => JSON.stringify([...r.taken[v][s.id]].sort());
        return { v, weight: n0 !== n1 ? 1 : 0, text: n0 !== n1 ? `the way through the tree takes ${n1} points, it took ${n0}` : ids(r0) !== ids(r1) ? `another way through the tree, of the same ${n1} points` : null };
      });
      const same = told.every((x) => x.text === told[0].text);
      for (const x of same ? told.slice(0, 1) : told) if (x.text) say(s.id, x.weight, same ? x.text : `${x.text} (${x.v})`);
    }
  }

  const acts = (x) => x.campaign.acts.map((a) => a.act);
  if (JSON.stringify(acts(was)) !== JSON.stringify(acts(now))) say("head", 2, `the campaign's acts were ${acts(was).join(", ")} and are ${acts(now).join(", ")}`);
  for (const id of namesOf(b).area) {
    const [a, z] = [was.campaign.areas[id], now.campaign.areas[id]];
    if (!z) say(at("area", id), 2, `area ${id}${a ? ` (${a.name.en})` : ""} is gone`);
    else if (a) {
      for (const k of ["act", "level"]) if (a[k] !== z[k]) say(at("area", id), 1, `area "${a.name.en}": ${k} ${a[k]} -> ${z[k]}`);
      if (a.name.en !== z.name.en) say(at("area", id), 1, `area "${a.name.en}" is called "${z.name.en}" now`);
    }
  }
  for (const s of b.stages) {
    const inActs = (x) => Object.entries(x.campaign.areas).filter(([, a]) => s.acts.includes(a.act)).map(([id]) => id);
    for (const id of new Set([...inActs(was), ...inActs(now)])) {
      const [a, z] = [givesOf(was.facts, id), givesOf(now.facts, id)];
      const area = (now.campaign.areas[id] ?? was.campaign.areas[id]).name.en;
      for (const x of a.filter((g) => !z.includes(g))) say(s.id, 1, `${area} gives no more: ${x}`);
      for (const x of z.filter((g) => !a.includes(g))) say(s.id, 1, `${area} gives now: ${x}`);
    }
  }
  if (b.game === "poe1") {
    for (const n of namesOf(b).gem) {
      const [a, z] = [was.ref.gems[n], ref.gems[names.get(`gem:${n}`) ?? n]];
      if (!a || !z) continue;
      const [x, y] = [gemAct(was.campaign, a.offered, b.class), gemAct(now.campaign, z.offered, b.class)];
      if (x !== y) say(at("gem", n), 1, `gem "${n}" is first had in act ${y ?? "none"}, it was ${x ?? "none"}`);
    }
  }
  // the format's own checks, on the guide with that mended: a gem before its level, too many points for the stage
  const stages = new Set(b.stages.map((s) => s.id));
  if (!rest.length) {
    for (const f of faultsOf(c, ref, now.campaign, terms)) {
      const [, where, what] = /^([^:]+): (.*)$/s.exec(f.slice(b.id.length + 2));
      say(stages.has(where) ? where : "head", 2, stages.has(where) ? what : `${where}: ${what}`);
    }
  }
  return out;
}

/** What to do with a guide, by its findings: the first guess, a person decides. */
export function triageOf(b, findings, stale) {
  const lead = new Set(b.stages.flatMap((s) => [...s.links.slice(0, 1).map((l) => l.gems[0]), ...(s.main ?? []).flatMap((m) => [m.clear, m.boss])]).filter(Boolean));
  const lost = findings.some((f) => f.weight === 2 && [...lead].some((g) => f.text === `gem "${g}" is gone`)) || findings.some((f) => /^ascendancy .* is gone$/.test(f.text));
  if (lost) return "REPLACE?  a main skill or the ascendancy is gone";
  if (findings.some((f) => f.weight === 2)) return "EDIT      something it names is gone, renamed or no longer fits";
  if (findings.some((f) => f.weight === 1)) return "LOOK      nothing broke; read what changed and edit where it matters";
  return `VALID     nothing it names changed${findings.length ? " but words" : ""}${stale ? '; read the patch notes, then bump "patch" and "checked"' : ""}`;
}

/** The findings as lines, the worst first: each once, with the stages it is in. What a gem reads now only with `words`. */
export function sayFindings(b, findings, words = false) {
  const by = new Map();
  for (const f of findings) by.set(f.text, { ...f, at: [...new Set([...(by.get(f.text)?.at ?? []), f.where])] });
  const order = ["head", ...b.stages.map((s) => s.id)];
  const place = (id) => {
    const s = b.stages.find((x) => x.id === id);
    return s ? `${id} (${s.from}-${s.to})` : "head";
  };
  const list = [...by.values()].sort((x, y) => y.weight - x.weight || order.indexOf(x.at[0]) - order.indexOf(y.at[0]));
  const wording = list.filter((f) => !words && f.text.includes(`: ${WORDING}: `));
  const out = list.filter((f) => !wording.includes(f)).map((f) => `  ${"-*!"[f.weight]} ${f.at.map(place).join(", ")}: ${f.text}`);
  if (wording.length) out.push(`  - ${WORDING} (--words shows how): ${wording.map((f) => /"([^"]+)"/.exec(f.text)[1]).join(", ")}`);
  return out;
}

/** The league names a guide's own words say: they are a league's, so they go stale. */
export const leaguesIn = (b, leagues) => leagues.filter((l) => textsOf(b).some(([, w]) => Object.values(w).some((t) => t.includes(l))) || b.credits.some((c) => c.title.includes(l)));

/** The leagues of leagues.json by game, without the permanent ones, which are words of their own. */
const leaguesOf = (list) => (game) => Object.values(list?.leagues ?? {}).flatMap((r) => r[game].slice(0, -1));

if (import.meta.main) {
  const args = process.argv.slice(2);
  const option = (name) => {
    const i = args.indexOf(name);
    return i < 0 ? undefined : args.splice(i, 2)[1];
  };
  const [since, only] = [option("--since") ?? "HEAD", option("--guide")];
  const words = args.includes("--words");
  const [poe1, poe2] = args.filter((a) => a !== "--words");
  if (!poe1 || !poe2) {
    console.error('bun .claude/skills/build-guide/check-league.mjs "<Path of Building Community>" "<Path of Building Community-PoE2>" [--since <commit>] [--guide <id>] [--words]');
    process.exit(2);
  }
  const before = (f) => execFileSync("git", ["show", `${since}:${f}`], { cwd: root, encoding: "utf8", maxBuffer: 1 << 28, stdio: ["ignore", "pipe", "pipe"] }).replaceAll("\r", "");
  const here = (f) => readFileSync(join(root, f), "utf8").replaceAll("\r", "");
  const data = "src/leveling/data";
  const wasRefs = JSON.parse(before(`${data}/builds-ref.json`));
  const terms = JSON.parse(here(`${data}/terms.json`));
  const versions = JSON.parse(here(`${data}/now.json`));
  const file = "website/src/lib/leagues.json";
  const leagues = JSON.parse(here(file));
  let oldLeagues = null;
  try {
    oldLeagues = JSON.parse(before(file));
  } catch {
    // the commit is from before there was the file
  }
  for (const [game, dir] of [["poe1", poe1], ["poe2", poe2]]) {
    const list = guides().map((g) => g.build).filter((b) => b.game === game && (!only || b.id === only));
    if (!list.length) continue;
    const files = [`${data}/${game}.json`, `${data}/facts-${game}.json`];
    const [was, now] = [before, here].map((read) => ({ campaign: JSON.parse(read(files[0])), facts: JSON.parse(read(files[1])) }));
    was.ref = wasRefs[game];
    now.data = dataOf(game, dir);
    console.log(`# ${game === "poe1" ? "Path of Exile" : "Path of Exile 2"}: Path of Building ${was.ref.pob}, tree ${was.ref.tree} -> ${now.data.pob}, tree ${now.data.tree}`);
    if (files.every((f) => before(f) === here(f))) console.log(`The campaign's data is that of ${since}: if the league changed the campaign, make it again first (scripts/leveling-data.mjs, leveling-facts.mjs).`);
    console.log(`The website's trade links open: ${leaguesOf(leagues)(game).join(", ")}, read on ${leagues.checked}. If a league has started since: bun scripts/guide-leagues.mjs`);
    const tree = now.data.tree.replace("_", ".");
    if (behind({ game, patch: versions[game].patch }, { [game]: { patch: tree } })) console.log(`${data}/now.json says ${versions[game].patch}, the passive tree is ${tree}'s: put the new version there first.`);
    for (const b of list) {
      const found = findingsOf(b, was, now, terms);
      console.log(`\n## ${b.id}\nchecked for ${b.patch} on ${b.checked}; follows ${b.credits[0].author}, ${b.credits[0].updated ? `updated ${b.credits[0].updated}` : "no update date noted"}: ${b.credits[0].link}`);
      const stale = behind(b, versions);
      if (stale) console.log(`NOT YET CHECKED for ${stale}, as its page says`);
      console.log(triageOf(b, found, stale));
      const named = leaguesIn(b, [...new Set([oldLeagues, leagues].flatMap((l) => leaguesOf(l)(game)))]);
      if (named.length) console.log(`its words name a league: ${named.join(", ")}`);
      for (const o of b.ours ?? []) console.log(`ours, to check again ourselves: ${o}`);
      for (const line of sayFindings(b, found, words)) console.log(line);
    }
    console.log("");
  }
}
