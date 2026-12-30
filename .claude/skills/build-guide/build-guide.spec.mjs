// The skill's scripts on made-up samples: bun test ./.claude/skills/build-guide
import { expect, test } from "bun:test";
import { readFileSync } from "node:fs";
import { join } from "node:path";
import { deflateSync } from "node:zlib";
import { findingsOf, sayFindings, triageOf } from "./check-league.mjs";
import { pairsOf, stageChanges } from "./compare-source.mjs";
import { textOf } from "./page-text.mjs";
import { treeOfStage, treesFor } from "./tree-of.mjs";
import { indexOf, sayStage, spanOf, stageOfPlanner, stagesOfXml, xmlOfCode } from "./read-source.mjs";

const node = (skill, name, more = {}) => ({ skill, name, stringId: `n${skill}`, ...more });
const data = {
  gems: [["a", "Spark Rain"], ["b", "Wide Reach I"], ["c", "Quick Hands"], ["d", "Cold Snapper"]].map(([id, name]) => ({ gameId: `Metadata/${id}`, name })),
  uniques: { "Old Boots": {} },
  treeData: { nodes: [node(1, "Start", { classesStart: ["Witch"] }), node(2, "Damage"), node(3, "Big Storm", { isNotable: true }), node(4, "Deep Cold", { isNotable: true }), node(5, "Own Way", { isNotable: true, ascendancyName: "X" })] },
};
const index = indexOf(data);
const planner = (change = {}) =>
  JSON.stringify({
    name: "Lvl 10-20 - made up",
    passives: [{ id: "n1" }, { id: "n2" }, { id: "n2" }, { id: "n3" }, { id: "n4", weapon_set: 1 }, { id: "n5" }],
    skills: [{ id: "Metadata/a", level_interval: [10, 100], support_skills: [{ id: "Metadata/b" }] }, { id: "Metadata/d" }],
    inventory_slots: [{ inventory_id: "Boots1", unique_name: "Old Boots" }],
    ...change,
  });

test("the levels or acts a title is for", () => {
  expect(spanOf("Lvl 23-46 - x")).toEqual({ levels: [23, 46] });
  expect(spanOf("lvl  52+ - x")).toEqual({ levels: [52, 100] });
  expect(spanOf("Act 3 to Act 6")).toEqual({ acts: [3, 6] });
  expect(spanOf("Act 5+6 - x")).toEqual({ acts: [5, 6] });
  expect(spanOf("Act 1")).toEqual({ acts: [1, 1] });
  expect(spanOf("Early maps")).toEqual({ early: true });
  expect(spanOf("Endgame")).toBeNull();
});

test("a planner's file: names for ids, a passive listed twice counted once, weapon sets apart", () => {
  const s = stageOfPlanner(planner(), index, "");
  expect(s.links).toEqual([{ gems: ["Spark Rain", "Wide Reach I"], from: 10 }, { gems: ["Cold Snapper"], from: null }]);
  expect(s.passives.points).toBe(2);
  expect(s.passives.sets).toEqual([1, 0]);
  expect(s.passives.names.get("Deep Cold")).toEqual({ ascendancy: false, set: 1 });
  expect(s.uniques).toEqual(["Old Boots"]);
  expect(sayStage(s)).toContain("- weapon set 1 only: Deep Cold");
  expect(stageOfPlanner(planner({ skills: [{ id: "Metadata/z" }] }), index, "").unknown).toEqual(["gem Metadata/z"]);
});

// Start - Damage - Big Storm - Deep Cold in weapon set 1; Attribute nodes 6 (from Damage) and 7 (far off), Far 8 alone
const treeData = { nodes: [...data.treeData.nodes, node(6, "Attribute"), node(7, "Attribute"), node(8, "Far")] };
const treeIndex = indexOf({ ...data, treeData });
const links = [[1, 2], [2, 3], [3, 4], [2, 6], [7, 8]];
const map = { starts: { Witch: 1 }, nodes: new Map([1, 2, 3, 4, 6, 7, 8].map((id) => [id, { to: new Set(links.flatMap(([a, z]) => (a === id ? [z] : z === id ? [a] : []))) }])) };
const treeOfFile = (passives) => treeOfStage(stageOfPlanner(JSON.stringify({ name: "x", passives }), treeIndex, ""), treeIndex, map);

test("a stage's tree from a planner's file: no start and no ascendancy, sets apart, the choices of attributes kept", () => {
  const { tree, said } = treeOfFile([{ id: "n2" }, { id: "n3" }, { id: "n6", additional_text: "Allocate Strength" }, { id: "n4", weapon_set: 1 }, { id: "n5" }]);
  expect(tree).toEqual({ nodes: [2, 3, 6], unordered: true, sets: [[4], []], attributes: { str: [6] } });
  expect(said).toEqual(['ascendancy, for "ascend": Own Way']);
  // what nothing leads to is named, not mended
  expect(treeOfFile([{ id: "n2" }]).tree).toEqual({ nodes: [2], unordered: true });
  const cut = treeOfFile([{ id: "n2" }, { id: "n8" }]);
  expect(cut.tree).toEqual({ nodes: [2, 8], unordered: true, apart: [8] });
  expect(cut.said.join()).toContain("Far (8)");
});

test("the list of attributes chosen after a file's passives is not of them", () => {
  // 6 taken, 7 only chosen
  const after = treeOfFile([{ id: "n6" }, { id: "n2" }, { id: "n5" }, { id: "n6" }, { id: "n7" }]);
  expect(after.tree).toEqual({ nodes: [2, 6], unordered: true });
  expect(after.said.join()).toContain("1 attribute passives left out");
  // with no such list, an attribute passive at the end is taken as any
  expect(treeOfFile([{ id: "n2" }, { id: "n6" }]).tree).toEqual({ nodes: [2, 6], unordered: true });
});

test("a build code's trees, by the stages of a guide", () => {
  const xml = `<PathOfBuilding2><Tree><Spec title="Act 1" nodes="1,2,5"/><Spec title="Act 2" nodes="1,2,3,4,6"><WeaponSet1 nodes="4"/><Overrides><AttributeOverride strNodes="" dexNodes="6" intNodes=""/></Overrides></Spec></Tree></PathOfBuilding2>`;
  const stages = stagesOfXml(xml, treeIndex).filter((s) => s.taken.length);
  const trees = stages.map((s) => treeOfStage(s, treeIndex, map));
  // a point of set 1 on top of the two of both
  expect(trees.map((t) => t.points)).toEqual([1, 4]);
  expect(trees.map((t) => t.tree)).toEqual([{ nodes: [2], unordered: true }, { nodes: [2, 3, 6], unordered: true, sets: [[4], []], attributes: { dex: [6] } }]);
  const b = { stages: [{ id: "act1", to: 15, acts: ["1"] }, { id: "act2", to: 30, acts: ["2"] }, { id: "act3", to: 45, acts: ["3"] }] };
  expect(treesFor(b, stages, {}, trees)).toEqual({ out: { act1: trees[0].tree, act2: trees[1].tree }, none: ["act3"] });
  expect(treesFor(b, stages, { act3: "act 1" }, trees).out.act3).toEqual(trees[0].tree);
  expect(() => treesFor(b, stages, { act3: "act 9" }, trees)).toThrow('no stage of the source has "act 9"');
});

test("what a quest gave costs no point and is not in the tree", () => {
  const quest = node(9, "Old Skull", { isQuestReward: true, isFreeAllocate: true });
  const own = indexOf({ ...data, treeData: { nodes: [...data.treeData.nodes, quest] } });
  const [s] = stagesOfXml('<PathOfBuilding2><Tree><Spec title="Act 1" nodes="1,2,9"/></Tree></PathOfBuilding2>', own);
  expect(treeOfStage(s, own, map)).toMatchObject({ points: 1, tree: { nodes: [2], unordered: true }, said: [] });
});

test("a passive some classes have by another name goes by the class's", () => {
  const own = indexOf({ ...data, treeData: { nodes: [node(3, "Big Storm", { isNotable: true, options: { Monk: { name: "Big Calm" } } })] } });
  const names = (ascendancy) => [...stageOfPlanner(planner({ passives: [{ id: "n3" }], ascendancy }), own, "").passives.names.keys()];
  expect([names("Monk1"), names("Witch2"), names(undefined)]).toEqual([["Big Calm"], ["Big Storm"], ["Big Storm"]]);
});

test("a build code: a stage for each title", () => {
  const xml = `<PathOfBuilding2><Tree><Spec title="^2Lvl 1-9" nodes="1,2,3"></Spec><Spec title="Lvl 10-20" nodes="1,2,3,4"><WeaponSet1 nodes="4"/></Spec></Tree>
    <Skills><SkillSet id="1" title="Lvl 1-9"><Skill enabled="true"><Gem nameSpec="Spark Rain" enabled="true"/></Skill></SkillSet>
    <SkillSet id="2" title="Lvl 10-20"><Skill enabled="true"><Gem nameSpec="Spark Rain"/><Gem nameSpec="Quick Hands" enabled="false"/></Skill><Skill enabled="false"><Gem nameSpec="Cold Snapper"/></Skill></SkillSet></Skills>
    <Items><Item id="1">Rarity: UNIQUE\nOld Boots\nRawhide Boots</Item><ItemSet id="1"><Slot name="Boots" itemId="1"/></ItemSet></Items></PathOfBuilding2>`;
  const code = deflateSync(xml).toString("base64").replaceAll("+", "-").replaceAll("/", "_");
  const [a, z] = stagesOfXml(xmlOfCode(code), index);
  expect([a.title, z.title]).toEqual(["Lvl 1-9", "Lvl 10-20"]);
  expect(z.links).toEqual([{ gems: ["Spark Rain"], from: null }]);
  expect(z.passives.names.get("Deep Cold").set).toBe(1);
  expect(a.uniques).toEqual(["Old Boots"]);
  expect(() => xmlOfCode("https://example.com/abc")).toThrow("not a link");
});

test("a saved page: a sentence keeps the names in it, and no script", () => {
  const html = `<!DOCTYPE html><title>A &amp; B</title><script>no()</script><h2>Skills</h2><p>Use <span><img src="x/spark.png"><b>Spark Rain</b></span> at level&nbsp;14, <a href="#">then
    Cold Snapper</a>.</p><ul><li>One</li><li><img alt="Old Boots" src="b.png"></li></ul><style>p{}</style>`;
  expect(textOf(html)).toBe("TITLE: A & B\n## Skills\nUse Spark Rain at level 14, then Cold Snapper.\n- One\n- [Old Boots]");
});

test("only what differs is said", () => {
  const was = stageOfPlanner(planner(), index, "");
  expect(stageChanges(was, was)).toEqual([]);
  const now = stageOfPlanner(planner({ passives: [{ id: "n2" }, { id: "n4" }], skills: [{ id: "Metadata/a", level_interval: [12, 100], support_skills: [{ id: "Metadata/c" }] }], inventory_slots: [] }), index, "");
  expect(stageChanges(was, now)).toEqual([
    "~ link Spark Rain: - Wide Reach I, + Quick Hands",
    "~ link Spark Rain: from level 12, it was 10",
    "- link Cold Snapper",
    "- passive Big Storm",
    "- passive Own Way (ascendancy)",
    "~ passive Deep Cold: both weapon sets, it was weapon set 1",
    "- unique Old Boots",
  ]);
});

test("a guide's stage goes with the source's that is most about it", () => {
  const stages = [{ id: "a", title: "a", span: { levels: [1, 14], acts: [1] } }, { id: "b", title: "b", span: { levels: [14, 30], acts: [2] } }, { id: "m", title: "m", span: { levels: [65, 80] }, maps: true }];
  const source = ["Lvl 1-5", "Lvl 6-14", "Lvl 15-30", "Early maps", "Endgame"].map((title) => ({ title, span: spanOf(title) }));
  expect(pairsOf(stages, source).map(([, z]) => z.title)).toEqual(["Lvl 6-14", "Lvl 15-30", "Early maps"]);
  expect(pairsOf(stages, source, { m: "endgame" })[2][1].title).toBe("Endgame");
  expect(() => pairsOf(stages, source, { m: "nothing" })).toThrow("no stage of the source");
});

// the shipped guide against its own data with things changed in it, as a league would
const root = join(import.meta.dir, "../../../src/leveling");
const json = (f) => JSON.parse(readFileSync(join(root, f), "utf8"));
const guide = json("../../guides/poe2/deadeye-ice-shot.json");
const now = () => ({ campaign: json("data/poe2.json"), facts: json("data/facts-poe2.json"), ref: json("data/builds-ref.json").poe2 });
const { POB2_DIR } = process.env;

test.skipIf(!POB2_DIR)("what a league changed is found, stage by stage", async () => {
  const { dataOf } = await import("../../../scripts/leveling-builds.mjs");
  const terms = json("../../guides/terms.json");
  const same = { ...now(), data: dataOf("poe2", POB2_DIR) };
  expect(findingsOf(guide, now(), same, terms)).toEqual([]);

  const next = { ...now(), data: dataOf("poe2", POB2_DIR) };
  next.data.gems.find((g) => g.name === "Snipe").name = "Sniped";
  next.data.gems = next.data.gems.filter((g) => g.name !== "Freezing Salvo");
  const deep = Object.values(next.data.treeData.nodes).find((n) => n.name === "Deep Freeze");
  // nothing leads to it
  for (const n of Object.values(next.data.treeData.nodes)) n.connections = (n.connections ?? []).filter((c) => c.id !== deep.skill && n !== deep);
  next.campaign.areas.G1_4.level += 2;
  const said = sayFindings(guide, findingsOf(guide, now(), next, terms)).join("\n");
  expect(said).toMatch(/! act2 .*gem "Snipe" is called "Sniped" now/);
  expect(said).toMatch(/! act2 .*gem "Freezing Salvo" is gone/);
  expect(said).toMatch(/! act2 .*passive "Deep Freeze": no way to it on the tree/);

  next.data.gems = next.data.gems.filter((g) => g.name !== "Ice Shot");
  expect(triageOf(guide, findingsOf(guide, now(), next, terms), null)).toStartWith("REPLACE?");
});

test.skipIf(!POB2_DIR)("an area's level and rewards that changed are found", async () => {
  const { dataOf } = await import("../../../scripts/leveling-builds.mjs");
  const next = { ...now(), data: dataOf("poe2", POB2_DIR) };
  const named = guide.stages[0].steps.map((s) => /\{area:([^}]+)\}/.exec(s.text.en)?.[1]).find(Boolean);
  next.campaign.areas[named].level += 2;
  const unique = guide.stages.flatMap((s) => s.gear.flatMap((g) => g.uniques ?? []))[0];
  next.data.uniques[unique].mods = ["Other than before"];
  next.facts.areas.G1_2.points[0].gives[0].text.en = "+5% to Cold Resistance";
  const said = sayFindings(guide, findingsOf(guide, now(), next, json("../../guides/terms.json"))).join("\n");
  expect(said).toMatch(/act1 .*: level \d+ -> \d+/);
  expect(said).toMatch(new RegExp(`unique "${unique}": mods: .* -> Other than before`));
  expect(said).toContain("gives now: Beira of the Rotten Pack: +5% to Cold Resistance");
});
