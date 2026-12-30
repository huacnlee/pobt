// The passives an author has taken by the end of each stage, as a guide's stages hold them (`tree`): from the game's build
// planner files (.build) or a Path of Building code. The tree goes to the output, what a person has to look at beside it.
//
//   bun .claude/skills/build-guide/tree-of.mjs "<Path of Building folder of the game>" <file or folder>...            by the source's titles
//   … --guide <id or file>              by the stages of that guide: those that end where one of the source's does
//   … --stage act2="Lvl 1-23"           the source's stage of this title for a stage of the guide's
//
// None of these sources says in which order the passives are taken, so each tree is `unordered`: put them in the author's
// order and take the mark away only where the author gives one (a video, a page's own list).
// Only what the source says: a stage of the guide's with none of the source's is named and left out.
import { existsSync, readFileSync } from "node:fs";
import { join } from "node:path";
import { dataOf, guides, mapOf } from "../../../scripts/leveling-builds.mjs";
import { CLUSTER, QUEST_POINTS } from "../../../src/leveling/core/builds.ts";
import { indexOf, readSource } from "./read-source.mjs";

/** The tree of a stage readSource gives, as the format has it; `points`: what it takes of those a character gets by levels
 * and quests; `said`: what to look at. */
export function treeOfStage(s, index, map) {
  const said = [];
  const nodes = new Set();
  const sets = [new Set(), new Set()];
  const [attributes, ascendancy, strange, cluster] = [{}, new Set(), new Set(), new Set()];
  for (const p of s.taken) {
    const n = typeof p.id === "number" ? index.node.get(p.id) : index.named.get(p.id);
    if (n ? n.expansionJewel?.parent || n.isProxy : p.id >= CLUSTER) {
      cluster.add(p.id);
      continue;
    }
    if (!n) {
      strange.add(p.id);
      continue;
    }
    const id = Number(n.skill);
    if (n.ascendancyName) {
      if (!n.isAscendancyStart) ascendancy.add(n.name);
      continue;
    }
    if (n.classStartIndex != null || n.classesStart) continue;
    // what a quest gave is in a build code among the passives, and costs no point
    if (n.isQuestReward) continue;
    (p.set ? sets[p.set - 1] : nodes).add(id);
    if (p.attribute) (attributes[p.attribute] ??= new Set()).add(id);
  }
  // one of both sets is no set's own
  const twice = new Set(sets.flatMap((x) => [...x].filter((id) => nodes.has(id))));
  for (const x of sets) for (const id of twice) x.delete(id);
  // what nothing leads to: a jewel's or an item's, or a hole in the source (a jewel socket is both sets', by the way of one)
  const start = Object.values(map.starts);
  const reach = (ids) => {
    const [seen, queue] = [new Set(), [...ids].filter((id) => [...(map.nodes.get(id)?.to ?? [])].some((o) => start.includes(o)))];
    for (const id of queue) {
      if (seen.has(id)) continue;
      seen.add(id);
      queue.push(...[...map.nodes.get(id).to].filter((o) => ids.has(o)));
    }
    return seen;
  };
  const spent = (id) => index.node.get(id).isMastery;
  const apart = new Set([[nodes, new Set([...nodes, ...sets[0], ...sets[1]])], ...sets.map((x) => [x, new Set([...nodes, ...x])])].flatMap(([own, all]) => {
    const seen = reach(all);
    return [...own].filter((id) => !seen.has(id) && !spent(id));
  }));
  const sorted = (x) => [...x].sort((a, b) => a - b);
  if (s.choices?.length) said.push(`${s.choices.length} attribute passives left out: the file has them only in its list of the attributes chosen, after those taken`);
  if (twice.size) said.push(`the source has these as both sets' and as one's: taken as both sets': ${[...twice].map((id) => `${index.node.get(id).name} (${id})`).join(", ")}`);
  if (strange.size) said.push(`not in the tree, left out (of another version?): ${[...strange].join(", ")}`);
  if (cluster.size) said.push(`${cluster.size} passives of cluster jewels: kept, on no way of the tree`);
  if (apart.size) said.push(`nothing leads to these ${apart.size}: a jewel's, or missing passives in the source: ${sorted(apart).map((id) => `${index.node.get(id).name} (${id})`).join(", ")}`);
  if (ascendancy.size) said.push(`ascendancy, for "ascend": ${[...ascendancy].join(", ")}`);
  const twoSets = sets.some((x) => x.size);
  const chosen = Object.fromEntries(Object.entries(attributes).map(([k, x]) => [k, sorted(x)]));
  const more = { unordered: true, ...(twoSets ? { sets: sets.map(sorted) } : {}), ...(Object.keys(chosen).length ? { attributes: chosen } : {}), ...(apart.size ? { apart: sorted(apart) } : {}) };
  // an ascendancy passive may give a point
  const given = s.taken.reduce((n, p) => n + Object.values((typeof p.id === "number" ? index.node.get(p.id) : index.named.get(p.id))?.stats ?? []).reduce((k, l) => k + Number(/^Grants (\d+) Passive Skill Points?$/.exec(l)?.[1] ?? 0), 0), 0);
  return { points: nodes.size + cluster.size + Math.max(...sets.map((x) => x.size)) - given, tree: { nodes: [...sorted(nodes), ...sorted(cluster)], ...more }, said };
}

/** Whether a source's stage ends where the guide's does. */
const endsWith = (s, z) => {
  if (!z.span) return false;
  if (z.span.levels) return Math.abs(z.span.levels[1] - s.to) <= 1;
  if (z.span.acts) return z.span.acts.at(-1) === Number(s.acts.at(-1));
  return !!z.span.early && !s.acts.length;
};

/** The trees by the guide's stages; `chosen`: a source's title by a stage's id. */
export function treesFor(b, stages, chosen, trees) {
  const [out, none] = [{}, []];
  let early = false;
  for (const s of b.stages) {
    const title = chosen[s.id];
    const named = (test) => stages.findIndex((z) => z.title.toLowerCase()[test](title.toLowerCase()));
    const own = !title ? stages.findIndex((z) => endsWith(s, z) && !(z.span.early && early)) : named("startsWith") >= 0 ? named("startsWith") : named("includes");
    if (title && own < 0) throw new Error(`no stage of the source has "${title}" in its title: ${stages.map((z) => z.title).join("; ")}`);
    if (!s.acts.length) early = true;
    if (own < 0) none.push(s.id);
    else out[s.id] = trees[own].tree;
  }
  return { out, none };
}

if (import.meta.main) {
  const args = process.argv.slice(2);
  const [chosen, plain] = [{}, []];
  let guide;
  while (args.length) {
    const a = args.shift();
    if (a === "--guide") guide = args.shift();
    else if (a === "--stage") {
      const [id, ...title] = args.shift().split("=");
      chosen[id] = title.join("=");
    } else plain.push(a);
  }
  const [dir, ...sources] = plain;
  if (!sources.length) {
    console.error('bun .claude/skills/build-guide/tree-of.mjs "<Path of Building folder of the game>" <file or folder>... [--guide <id or file>] [--stage <stage>=<title>]...');
    process.exit(1);
  }
  const game = existsSync(join(dir, "Modules/BuildExportPoE2.lua")) ? "poe2" : "poe1";
  const data = dataOf(game, dir);
  const [index, map] = [indexOf(data), mapOf(game, data.treeData, undefined, true)];
  const stages = readSource(sources, data).filter((s) => s.taken.length);
  const trees = stages.map((s) => treeOfStage(s, index, map));
  stages.forEach((s, i) => {
    const t = trees[i].tree;
    console.error(`${s.title}: ${t.nodes.length} passives${t.sets ? `, ${t.sets.map((x) => x.length).join(" and ")} of the weapon sets` : ""}; a character of level ${Math.max(1, trees[i].points + 1 - QUEST_POINTS[game])} has the points, with every quest's`);
    for (const x of trees[i].said) console.error(`  ${x}`);
  });
  let out = Object.fromEntries(stages.map((s, i) => [s.title, trees[i].tree]));
  if (guide) {
    const b = existsSync(guide) ? JSON.parse(readFileSync(guide, "utf8")) : guides().find((g) => g.build.id === guide)?.build;
    if (!b) throw new Error(`no guide ${guide}`);
    const r = treesFor(b, stages, chosen, trees);
    if (r.none.length) console.error(`\nThe source has no tree for the end of: ${r.none.join(", ")}. Name one with --stage, or end the guide's stages where the author's do.`);
    out = r.out;
  }
  console.log(`{\n${Object.entries(out).map(([k, t]) => `${JSON.stringify(k)}: ${JSON.stringify(t)}`).join(",\n")}\n}`);
}
