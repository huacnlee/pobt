// What a build's source says, stage by stage: the game's build planner files (.build) or a Path of Building code, with the
// names of a Path of Building's data in place of ids.
//
//   bun .claude/skills/build-guide/read-source.mjs "<Path of Building folder of the game>" <file or folder>...
//
// A .build file is one stage, a code (saved in a text file) one per tree or skill set. Gear is only the text the source
// gives: a planner's is what the build ends with, not what the stage has.
import { readdirSync, readFileSync, statSync } from "node:fs";
import { basename, join } from "node:path";
import { inflateSync } from "node:zlib";
import { dataOf, seenBy } from "../../../scripts/leveling-builds.mjs";

/** The levels or acts a stage's title says it is for ("Lvl 23-46", "52+", "Act 3 to Act 6"); null: it does not say. */
export function spanOf(title) {
  const act = /\bacts?\s*(\d+)(?:\s*(?:-|–|\+|to|&|and)\s*(?:act\s*)?(\d+))?/i.exec(title);
  if (act) return { acts: [Number(act[1]), Number(act[2] ?? act[1])] };
  const level = /\b(?:lvl|levels?|lv)\.?\s*(\d+)(?:\s*(?:-|–|to)\s*(\d+)|\s*(\+))?/i.exec(title);
  if (level) return { levels: [Number(level[1]), level[2] ? Number(level[2]) : level[3] ? 100 : Number(level[1])] };
  return /\bearly\s+(maps?|endgame)\b/i.test(title) ? { early: true } : null;
}

/** Path of Building's data by the ids a source has. */
export function indexOf(data) {
  const nodes = Object.values(data.treeData.nodes).filter((n) => n?.skill != null);
  return {
    gem: new Map(data.gems.filter((g) => g.gameId).map((g) => [g.gameId, g.name]).reverse()),
    node: new Map(nodes.map((n) => [Number(n.skill), n])),
    named: new Map(nodes.filter((n) => n.stringId).map((n) => [n.stringId, n])),
    unique: new Set(Object.keys(data.uniques)),
  };
}

const big = (n) => n.isNotable || n.isKeystone;
const strip = (s) => s.replace(/\s+/g, " ").trim();

/** Passives as a stage has them: the notables, keystones and ascendancy's by name, and how many in all; each once. */
function passivesOf(list, index, unknown, cls) {
  const names = new Map();
  const [main, sets, ascendancy] = [new Set(), { 1: new Set(), 2: new Set() }, new Set()];
  for (const { id, set } of list) {
    const of = typeof id === "number" ? index.node.get(id) : index.named.get(id);
    const n = of && seenBy(of, cls);
    if (!n) {
      unknown.push(`passive ${id}`);
      continue;
    }
    if (n.classStartIndex != null || n.classesStart || n.isAscendancyStart || n.isMastery) continue;
    (n.ascendancyName ? ascendancy : set ? sets[set] : main).add(n.skill);
    if (!big(n)) continue;
    // the same passive in the tree and in a weapon set is the character's in both
    const had = names.get(n.name);
    names.set(n.name, had && had.set !== set ? { ascendancy: had.ascendancy } : { ascendancy: !!n.ascendancyName, ...(set ? { set } : {}) });
  }
  return { names, points: main.size, sets: [sets[1].size, sets[2].size], ascendancy: ascendancy.size };
}

/** The passives of a .build file, without the list some exporters put after them: the attribute chosen in each passive that
 * gives any, those not taken yet as well. It is known by its place, the plain attribute passives at the end that name no
 * weapon set, after the ascendancy's; in a file with none of those, after the last one that comes again. */
function takenOf(list, index) {
  const at = list.map((p) => (typeof p === "string" ? { id: p } : p));
  const plain = (p) => index.named.get(p.id)?.name === "Attribute" && !("weapon_set" in p) && !p.additional_text;
  let first = at.length;
  while (first && plain(at[first - 1])) first--;
  if (!index.named.get(at[first - 1]?.id)?.ascendancyName) {
    // the last of those taken run into it
    const again = (i) => at.slice(i + 1).some((p) => p.id === at[i].id);
    if (!at.slice(0, first).some((p) => at.slice(first).some((x) => x.id === p.id)) && !at.slice(first).some((_, i) => again(first + i))) return { taken: at, choices: [] };
    while (first < at.length && again(first)) first++;
  }
  const taken = at.slice(0, first);
  return { taken, choices: at.slice(first).filter((p) => !taken.some((x) => x.id === p.id)).map((p) => p.id) };
}

/** A stage of a .build file's text; `level`: only what the file shows a character of that level. */
export function stageOfPlanner(text, index, title, level) {
  const b = JSON.parse(text);
  if (level) {
    const shown = ({ level_interval: l }) => !l || ((l[0] ?? 0) <= level && level <= (l[1] ?? 100));
    for (const k of ["passives", "skills", "inventory_slots"]) b[k] = (b[k] ?? []).filter(shown);
  }
  const unknown = [];
  const gem = (id) => {
    const name = index.gem.get(id);
    if (!name) unknown.push(`gem ${id}`);
    return name ?? `?${id.split("/").at(-1)}`;
  };
  const from = (x) => x.level_interval?.[0] ?? null;
  const links = (b.skills ?? []).map((s) => ({ gems: [s.id, ...(s.support_skills ?? []).map((x) => x.id)].map(gem), from: from(s) }));
  const gear = (b.inventory_slots ?? []).map((s) => ({ at: s.inventory_id, lines: String(s.additional_text ?? s.unique_name ?? "").split(/\r?\n/).map(strip).filter(Boolean), from: from(s) }));
  const { taken, choices } = takenOf(b.passives ?? [], index);
  const out = stage(b.name ?? title, links, taken.map((p) => ({ id: p.id, set: p.weapon_set || undefined, attribute: /^Allocate (Str|Dex|Int)/.exec(p.additional_text ?? "")?.[1].toLowerCase() })), gear, index, unknown, b.ascendancy, /^[A-Za-z]+/.exec(b.ascendancy ?? "")?.[0]);
  return { ...out, choices };
}

/** `cls`: the class, by whose names some passives go; none where the source does not say. */
function stage(title, links, passives, gear, index, unknown, ascendancy, cls) {
  const uniques = [...new Set(gear.flatMap((g) => g.lines.slice(0, 2)).filter((l) => index.unique.has(l)))];
  return { title, span: spanOf(title), ascendancy, links, passives: passivesOf(passives, index, unknown, cls), taken: passives, gear, uniques, unknown: [...new Set(unknown)] };
}

const unescape = (s) => s.replace(/&(lt|gt|quot|apos|amp|#(\d+));/g, (_, k, n) => (n ? String.fromCodePoint(Number(n)) : { lt: "<", gt: ">", quot: '"', apos: "'", amp: "&" }[k]));
const attrs = (s) => Object.fromEntries([...s.matchAll(/([\w:]+)="([^"]*)"/g)].map((m) => [m[1], unescape(m[2])]));
/** The elements `tag` of `xml`, not nested in themselves: their attributes and what is in them. */
const elements = (xml, tag) => [...xml.matchAll(new RegExp(`<${tag}(\\s[^>]*?)?(?:/>|>([\\s\\S]*?)</${tag}>)`, "g"))].map((m) => ({ ...attrs(m[1] ?? ""), inner: m[2] ?? "" }));

/** The stages of a Path of Building build: a tree, a skill set and an item set of the same title make one. */
export function stagesOfXml(xml, index) {
  const plain = (t) => strip((t ?? "").replace(/\^(x[0-9a-fA-F]{6}|\d)/g, ""));
  const cls = /<Build\b[^>]*\bclassName="([^"]+)"/.exec(xml)?.[1];
  const specs = elements(xml, "Spec").map((s) => ({ ...s, title: plain(s.title) }));
  const inSkills = elements(xml, "Skills")[0]?.inner ?? "";
  const own = elements(inSkills, "SkillSet");
  const sets = (own.length ? own : [{ inner: inSkills }]).map((s) => ({ ...s, title: plain(s.title) }));
  const inItems = elements(xml, "Items")[0]?.inner ?? "";
  const items = new Map(elements(inItems, "Item").map((i) => [i.id, unescape(i.inner).split(/\r?\n/).map(strip).filter((l) => l && !l.startsWith("<"))]));
  const itemSets = elements(inItems, "ItemSet").map((s) => ({ ...s, title: plain(s.title) }));
  const titles = [...new Set([...specs, ...sets].map((s) => s.title))];
  const of = (list, title) => list.find((s) => s.title === title) ?? (list.length === 1 ? list[0] : null);
  return titles.map((title) => {
    const unknown = [];
    const spec = of(specs, title);
    const passives = (spec?.nodes ?? "").split(",").filter(Boolean).map((id) => ({ id: Number(id) }));
    for (const set of [1, 2]) {
      const nodes = new Set((elements(spec?.inner ?? "", `WeaponSet${set}`)[0]?.nodes ?? "").split(",").filter(Boolean).map(Number));
      for (const p of passives) if (nodes.has(p.id)) p.set = set;
    }
    // the attribute chosen in a passive that gives any
    for (const o of elements(spec?.inner ?? "", "AttributeOverride")) {
      for (const k of ["str", "dex", "int"]) for (const id of (o[`${k}Nodes`] ?? "").split(",").filter(Boolean)) for (const p of passives) if (p.id === Number(id)) p.attribute = k;
    }
    const links = elements(of(sets, title)?.inner ?? "", "Skill")
      .filter((s) => s.enabled !== "false")
      .map((s) => ({ gems: elements(s.inner, "Gem").filter((g) => g.enabled !== "false" && g.nameSpec).map((g) => g.nameSpec), from: null }))
      .filter((l) => l.gems.length);
    const gear = elements(of(itemSets, title)?.inner ?? "", "Slot")
      .filter((s) => items.has(s.itemId))
      .map((s) => ({ at: s.name, lines: items.get(s.itemId).filter((l) => !/^Rarity:/i.test(l)), from: null }));
    return stage(title || "the build", links, passives, gear, index, unknown, undefined, cls);
  });
}

/** A build code's text as its XML. */
export function xmlOfCode(code) {
  const packed = code.replace(/\s+/g, "");
  if (!/^[\w+/=-]+$/.test(packed)) throw new Error("not a build code: save the code itself, not a link to it");
  return inflateSync(Buffer.from(packed.replaceAll("-", "+").replaceAll("_", "/"), "base64")).toString("utf8");
}

/** The stages of the source files at `paths` (a folder: its .build files), in the order of their levels or acts. */
export function readSource(paths, data) {
  const index = indexOf(data);
  const files = paths.flatMap((p) => (statSync(p).isDirectory() ? readdirSync(p).filter((f) => f.endsWith(".build")).map((f) => join(p, f)) : [p]));
  if (!files.length) throw new Error("no .build file there");
  const out = files.flatMap((f) => {
    const text = readFileSync(f, "utf8").replace(/^\ufeff/, "").trim();
    if (text.startsWith("{")) return [stageOfPlanner(text, index, basename(f, ".build"))];
    return stagesOfXml(text.startsWith("<") ? text : xmlOfCode(text), index);
  });
  const order = (s) => s.span?.levels?.[0] ?? (s.span?.acts ? s.span.acts[0] : s.span?.early ? 1000 : 1001);
  return out.map((s, i) => ({ s, i })).sort((a, b) => order(a.s) - order(b.s) || a.i - b.i).map((x) => x.s);
}

/** A stage as text. */
export function sayStage(s) {
  const names = [...s.passives.names];
  const list = (want) => names.filter(([, p]) => want(p)).map(([n]) => n).join(", ") || "none";
  const { points, sets } = s.passives;
  return [
    `## ${s.title}${s.ascendancy ? ` (${s.ascendancy})` : ""}`,
    ...s.links.map((l) => `- ${l.gems.join(" - ")}${l.from ? ` (from level ${l.from})` : ""}`),
    `Passives: ${points} taken${sets[0] || sets[1] ? `, and ${sets[0]} / ${sets[1]} of weapon sets 1 / 2` : ""}`,
    `- notables and keystones: ${list((p) => !p.ascendancy && !p.set)}`,
    ...[1, 2].filter((n) => sets[n - 1]).map((n) => `- weapon set ${n} only: ${list((p) => p.set === n)}`),
    `- ascendancy: ${list((p) => p.ascendancy)}`,
    ...(s.gear.length ? ["Gear, as the build ends with it:", ...s.gear.map((g) => `- ${g.at}: ${g.lines.join("; ")}`)] : []),
    ...(s.unknown.length ? [`Not in this Path of Building's data: ${s.unknown.join(", ")}`] : []),
  ].join("\n");
}

if (import.meta.main) {
  const [dir, ...paths] = process.argv.slice(2);
  if (!dir || !paths.length) {
    console.error('bun .claude/skills/build-guide/read-source.mjs "<Path of Building folder of the game>" <file or folder>...');
    process.exit(2);
  }
  console.log(readSource(paths, dataOf(/PoE2/i.test(readFileSync(join(dir, "manifest.xml"), "utf8")) ? "poe2" : "poe1", dir)).map(sayStage).join("\n\n"));
}
