// What a source says otherwise than a guide shipped, or than an older copy of the same source, stage by stage: only the
// differences, so only those are edited.
//
//   bun .claude/skills/build-guide/compare-source.mjs "<Path of Building folder of the game>" <guide id | older source> <newer source>
//     [--variant rich] [--stage <guide's stage>=<part of the source's stage title>]...
//
// A source is what read-source.mjs reads: a .build file, a folder of them, a build code in a text file. A guide made from
// several sources differs from each on purpose: an older copy of the same source shows best what its author changed.
import { existsSync, readFileSync } from "node:fs";
import { join } from "node:path";
import { dataOf, guides, seenBy } from "../../../scripts/leveling-builds.mjs";
import { shownIn } from "../../../src/leveling/core/builds.ts";
import { setsOf, takenBy } from "../../../src/leveling/core/guide-page.ts";
import { readSource } from "./read-source.mjs";

/** A guide's stages in the form read-source.mjs gives a source's; `passed`: notables only on the way to those it names. */
export function stagesOfGuide(b, variant, route, data) {
  const nodes = new Map(Object.values(data.treeData.nodes).map((n) => [Number(n?.skill), n && seenBy(n, b.class)]));
  let ascended = [];
  let named = [];
  return b.stages.map((s) => {
    for (const a of b.ascend.filter((x) => x.stage === s.id)) ascended = [...ascended.filter((n) => !a.drop?.includes(n)), ...a.names];
    for (const p of shownIn(s.passives, variant)) named = [...named.filter((n) => !p.drop?.includes(n)), ...(p.anoint ? [] : p.names)];
    const sets = setsOf(route, s, variant);
    const { had, now } = takenBy(b, route, s, variant);
    const way = [...had, ...now, ...sets.flat()].map((id) => nodes.get(id)).filter((n) => n && (n.isNotable || n.isKeystone)).map((n) => n.name);
    // an author's tree says itself what is gone, and which set has what is there
    if (s.tree) named = named.filter((n) => way.includes(n));
    const setOf = (n) => sets.findIndex((ids) => ids.some((id) => nodes.get(id)?.name === n)) + 1;
    return {
      id: s.id,
      title: `${s.id} (${s.from}-${s.to}${s.acts.length ? `, act ${s.acts.join(", ")}` : ", maps"})`,
      span: { levels: [s.from, s.to], ...(s.acts.length ? { acts: s.acts.map(Number) } : {}) },
      maps: !s.acts.length,
      links: shownIn(s.links, variant).map((l) => ({ gems: l.gems, from: null, optional: l.optional })),
      passives: { names: new Map([...named.map((n) => [n, { ascendancy: false, ...(setOf(n) ? { set: setOf(n) } : {}) }]), ...ascended.map((n) => [n, { ascendancy: true }])]), points: had.length + now.length },
      passed: new Set(way),
      uniques: [...new Set(shownIn(s.gear, variant).flatMap((g) => g.uniques ?? []))],
      unknown: [],
    };
  });
}

/** How much of stage `a` a source's stage is about; 0: not at all. */
function overlap(a, z, firstMaps) {
  if (!z.span) return 0;
  if (z.span.early) return a.span?.early || (a.maps && firstMaps) ? 1 : 0;
  if (z.span.acts && a.span?.acts) return Math.max(0, Math.min(z.span.acts[1], a.span.acts.at(-1)) - Math.max(z.span.acts[0], a.span.acts[0]) + 1);
  if (z.span.levels && a.span?.levels) return Math.max(0, Math.min(z.span.levels[1], a.span.levels[1]) - Math.max(z.span.levels[0], a.span.levels[0]));
  return 0;
}

/** Which stage of `newer` each of `older` is compared with: by its title's exact likeness, then by its levels or acts. */
export function pairsOf(older, newer, chosen = {}) {
  const firstMaps = older.findIndex((s) => s.maps);
  return older.map((a, i) => {
    const by = chosen[a.id];
    if (by) {
      const z = newer.find((s) => s.title.toLowerCase().includes(by.toLowerCase()));
      if (!z) throw new Error(`no stage of the source has "${by}" in its title: ${newer.map((s) => s.title).join("; ")}`);
      return [a, z];
    }
    const same = newer.find((s) => s.title === a.title);
    if (same) return [a, same];
    const best = newer.map((z) => ({ z, n: overlap(a, z, i === firstMaps) })).sort((x, y) => y.n - x.n)[0];
    return [a, best?.n > 0 ? best.z : null];
  });
}

const less = (a, z) => a.filter((x) => !z.includes(x));

/** The links of two stages, each paired with the one of the same first gem that shares most, else of which it shares half. */
function linkChanges(was, now) {
  const out = [];
  const left = [...was];
  const shared = (a, z) => a.gems.filter((g) => z.gems.includes(g)).length;
  const take = (l, may) => {
    const best = left.filter((o) => may(o)).sort((x, y) => shared(y, l) - shared(x, l))[0];
    if (best) left.splice(left.indexOf(best), 1);
    return best;
  };
  const pairs = now.map((l) => [l, take(l, (o) => o.gems[0] === l.gems[0])]).map(([l, o]) => [l, o ?? take(l, (x) => shared(x, l) * 2 > Math.max(x.gems.length, l.gems.length))]);
  for (const [l, o] of pairs) {
    if (!o) {
      out.push(`+ link ${l.gems.join(" - ")}${l.from ? ` (from level ${l.from})` : ""}`);
      continue;
    }
    const [add, gone] = [less(l.gems, o.gems), less(o.gems, l.gems)];
    if (add.length || gone.length) out.push(`~ link ${o.gems[0]}: ${[...gone.map((g) => `- ${g}`), ...add.map((g) => `+ ${g}`)].join(", ")}`);
    if (l.from && o.from && l.from !== o.from) out.push(`~ link ${o.gems[0]}: from level ${l.from}, it was ${o.from}`);
  }
  for (const o of left) out.push(`- link ${o.gems.join(" - ")}${o.optional ? " (optional in the guide)" : ""}`);
  return out;
}

/** What `now` has otherwise than `was`, a line each. */
export function stageChanges(was, now) {
  const out = linkChanges(was.links, now.links);
  const [a, z] = [was.passives.names, now.passives.names];
  const tag = (p) => (p.ascendancy ? " (ascendancy)" : p.set ? ` (weapon set ${p.set})` : "");
  for (const [n, p] of z) if (!a.has(n) && !was.passed?.has(n)) out.push(`+ passive ${n}${tag(p)}`);
  for (const [n, p] of a) if (!z.has(n)) out.push(`- passive ${n}${tag(p)}`);
  if (!was.passed) for (const [n, p] of z) if (a.has(n) && a.get(n).set !== p.set) out.push(`~ passive ${n}: ${p.set ? `weapon set ${p.set}` : "both weapon sets"}, it was ${a.get(n).set ? `weapon set ${a.get(n).set}` : "both"}`);
  if (was.passives.points !== now.passives.points) out.push(`~ ${now.passives.points} passives taken${now.passives.sets?.some(Boolean) ? ` and ${now.passives.sets.join(" / ")} of the weapon sets` : ""}, it was ${was.passives.points}`);
  for (const u of less(now.uniques, was.uniques)) out.push(`+ unique ${u}`);
  for (const u of less(was.uniques, now.uniques)) out.push(`- unique ${u}`);
  return out;
}

if (import.meta.main) {
  const args = process.argv.slice(2);
  const [chosen, plain] = [{}, []];
  let variant = "start";
  while (args.length) {
    const a = args.shift();
    if (a === "--variant") variant = args.shift();
    else if (a === "--stage") {
      const [id, ...title] = args.shift().split("=");
      chosen[id] = title.join("=");
    } else plain.push(a);
  }
  const [dir, old, newer] = plain;
  if (!newer || !["start", "rich"].includes(variant)) {
    console.error('bun .claude/skills/build-guide/compare-source.mjs "<Path of Building folder of the game>" <guide id | older source> <newer source> [--variant rich] [--stage <stage>=<title>]...');
    process.exit(2);
  }
  const game = /PoE2/i.test(readFileSync(join(dir, "manifest.xml"), "utf8")) ? "poe2" : "poe1";
  const data = dataOf(game, dir);
  const guide = guides().find((g) => g.build.id === old)?.build;
  if (!guide && !existsSync(old)) throw new Error(`${old} is neither a guide of src/leveling/builds nor a file`);
  if (guide && guide.game !== game) throw new Error(`${old} is of ${guide.game}, that folder's Path of Building of ${game}`);
  const refs = guide && JSON.parse(readFileSync(join(import.meta.dir, "../../../src/leveling/data/builds-ref.json"), "utf8"))[game];
  const was = guide ? stagesOfGuide(guide, variant, refs.routes[guide.id], data) : readSource([old], data);
  const now = readSource([newer], data);
  const pairs = pairsOf(was, now, chosen);
  let n = 0;
  console.log("+ only in the newer, - only in the older, ~ changed");
  for (const [a, z] of pairs) {
    if (!z) {
      console.log(`\n## ${a.title}: no stage of the newer source is about it`);
      n++;
      continue;
    }
    const lines = stageChanges(a, z);
    n += lines.length;
    console.log(`\n## ${a.title}${a.title === z.title ? "" : ` <- ${z.title}`}${lines.length ? "" : ": nothing differs"}`);
    for (const l of lines) console.log(l);
  }
  for (const s of now.filter((x) => !pairs.some(([, z]) => z === x))) console.log(`\n## "${s.title}" of the newer source is compared with no stage`);
  const unknown = [...new Set(now.flatMap((s) => s.unknown))];
  if (unknown.length) console.log(`\nNot in this Path of Building's data (update it, or the source is of another version): ${unknown.join(", ")}`);
  console.log(`\n${n} differences`);
}
