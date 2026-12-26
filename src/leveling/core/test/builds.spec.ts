// The build guides shipped (guides/poe1, guides/poe2) against what the game's data says (data/builds-ref.json) and the
// campaign; with POB_DIR and POB2_DIR set, that data against the installed Path of Building.
import { describe, expect, test } from "bun:test";
import { readdirSync, readFileSync } from "node:fs";
import { join } from "node:path";
import { inflateSync } from "node:zlib";
import { behind, type Build, faultsOf, gearSearch, gemAct, gemSearch, namedIn, notesOf, piecesOf, type Refs, saysPassives, searchJson, shownIn, stageAt, stepsIn, type Terms, type GemNotes, treeOf, CLUSTER, VARIANTS, wordsIn } from "../builds";
import { authorsOf, BOARD, boardOf, gemLevel, goneGems, mainGems, merchantSearch, newGems, pobCode, pobXml, readyOf, sheetOf, statLines, stepOf, takenBy, targetsOf, treePart, turnsOf } from "../guide-page";
import type { Campaign } from "../campaign";

const leveling = join(import.meta.dir, "../..");
const json = <T>(file: string) => JSON.parse(readFileSync(join(leveling, file), "utf8")) as T;
const root = join(leveling, "../..");
const files = ["poe1", "poe2"].flatMap((game) => readdirSync(join(root, "guides", game)).map((f) => `${game}/${f}`));
const own = <T>(file: string) => json<T>(join("../../guides", file));
const refs = json<Refs>("data/builds-ref.json");
const campaigns = { poe1: json<Campaign>("data/poe1.json"), poe2: json<Campaign>("data/poe2.json") };
const terms = own<Terms>("terms.json");
const words = json<Record<"poe1" | "poe2", { passives: Record<string, { name: string; stats: (string | null)[] }> }>>("data/builds-words.json");
const guides = files.map((f) => ({ f, b: own<Build>(f) }));
const deadeye = guides.find((g) => g.b.id === "poe1-deadeye-one-arrow-three-links")!.b;
const permafrost = guides.find((g) => g.b.id === "poe2-mercenary-permafrost")!.b;
const faults = (b: Build) => faultsOf(b, refs[b.game], campaigns[b.game], terms).join("\n");
/** A guide with one thing changed. */
const changed = (b: Build, change: (b: Build) => void) => {
  const copy = structuredClone(b);
  change(copy);
  return faults(copy);
};

describe("every guide shipped", () => {
  for (const { f, b } of guides) {
    test(f, () => {
      expect(`${b.id}.json`).toBe(f.replace("/", "-"));
      expect(f).toStartWith(`${b.game}/`);
      expect(faults(b)).toBe("");
      // listed, so the app loads it
      expect(readFileSync(join(leveling, "build-choice.ts"), "utf8")).toContain(`"../../guides/${f}?url"`);
    });
  }

  test.skipIf(!process.env.POB_DIR || !process.env.POB2_DIR)("the reference is what Path of Building's data makes", async () => {
    const { makeRefs } = await import("../../../../scripts/leveling-builds.mjs");
    expect(makeRefs({ poe1: process.env.POB_DIR, poe2: process.env.POB2_DIR })).toEqual(refs);
  });
});

test("every gem of a guide is said in plain words, in both languages; every term is", () => {
  const notes: GemNotes = { poe1: own("gem-notes/poe1.json"), poe2: own("gem-notes/poe2.json") };
  for (const game of ["poe1", "poe2"] as const) for (const g of Object.keys(refs[game].gems)) expect(notes[game][g]?.en && notes[game][g]?.["zh-rCN"], `${game} ${g}`).toBeTruthy();
  for (const [k, w] of Object.entries(terms)) expect(w.name.en && w.name["zh-rCN"] && w.text.en && w.text["zh-rCN"], k).toBeTruthy();
});

describe("a fault is found", () => {
  test("a gem the game does not have", () => {
    expect(changed(deadeye, (b) => (b.stages[0]!.links[0]!.gems[0] = "Ice Shoot"))).toContain("gem: Ice Shoot is not in the game's data");
  });
  test("a gem before its level, or before the act that gives it", () => {
    expect(changed(deadeye, (b) => (b.stages[0]!.links[0]!.gems[1] = "Trinity"))).toContain("Trinity asks for level 18");
    expect(changed(deadeye, (b) => (b.stages[1]!.links[0]!.gems[1] = "Artillery Ballista"))).toContain("Artillery Ballista asks for level 28");
    expect(changed(permafrost, (b) => b.stages[0]!.links.push({ gems: ["Berserk"], role: b.name }))).toContain("Berserk asks for level");
  });
  test("a link that cannot be: a gem twice, a support first, too many sockets", () => {
    expect(changed(deadeye, (b) => b.stages[0]!.links[0]!.gems.push("Mirage Archer"))).toContain("a gem twice");
    expect(changed(permafrost, (b) => b.stages[0]!.links[0]!.gems.reverse())).toContain("a skill, then its supports");
    expect(changed(deadeye, (b) => b.stages.at(-1)!.links.push(...b.stages.at(-1)!.links))).toContain("a character has 24 sockets");
  });
  test("stages that leave a gap, an act or a variant out", () => {
    expect(changed(deadeye, (b) => (b.stages[1]!.from = 14))).toContain("the one before ends at 12");
    expect(changed(deadeye, (b) => b.stages[2]!.acts.pop())).toContain("no stage of act 10");
    expect(changed(deadeye, (b) => b.stages[0]!.links.forEach((l) => (l.only = "rich")))).toContain("links: none in the variant start");
  });
  test("a text of one language, or that names another thing in it", () => {
    expect(changed(deadeye, (b) => (b.summary["zh-rCN"] = ""))).toContain("no zh-rCN text");
    expect(changed(deadeye, (b) => (b.stages[0]!.goal["zh-rCN"] = "拿到 {gem:Pierce}"))).toContain("in Chinese");
    expect(changed(deadeye, (b) => (b.promise = { en: "{gem:Pierce}", "zh-rCN": "{gem:Pierce}" }))).toContain("a title names nothing");
    expect(changed(deadeye, (b) => (b.stages.find((s) => s.steps.length)!.steps[0]!.text = { en: "{area:9_9_9}", "zh-rCN": "{area:9_9_9}" }))).toContain("area: 9_9_9");
  });
  test("a unique with nothing in its place, a place that is none, a stage with nothing to check", () => {
    // asked of a guide whose way through the tree is not its author's
    const ours = (b: Build) => b.stages.forEach((s) => delete s.tree);
    expect(changed(permafrost, (b) => (ours(b), b.stages.forEach((s) => s.gear.forEach((g) => delete g.instead))))).toContain('no "instead"');
    expect(changed(permafrost, (b) => (b.stages[0]!.gear[0]!.at = []))).toContain('"at" is not a place');
    expect(changed(permafrost, (b) => (ours(b), (b.stages[0]!.ready = { have: [] })))).toContain("ready: none in the variant start");
    expect(changed(permafrost, (b) => (ours(b), (b.first = [])))).toContain("first: none in the variant start");
    expect(changed(permafrost, (b) => (b.ascend[0]!.stage = "act9"))).toContain("no stage act9");
  });
  test("a guide that does not say whose it is made from, or an example that is nobody's", () => {
    expect(changed(deadeye, (b) => (b.credits = []))).toContain("whose guides is it made from?");
    expect(changed(deadeye, (b) => delete (b as Partial<Build>).credits)).toContain('no "credits"');
    expect(changed(deadeye, (b) => (b.credits[0]!.link = "bilibili"))).toContain("an author, a title and a link");
    expect(changed(deadeye, (b) => (b.stages.find((s) => s.sample)!.sample!.by = "nobody"))).toContain("nobody is not in the credits");
  });
  test("a tree of some stages only; one the reference was not made of", () => {
    expect(changed(permafrost, (b) => b.stages.forEach((s, i) => (i ? delete s.tree : (s.tree = [1]))))).toMatch(/tree: none of act2, .*: every stage has its author's, or none has/);
    expect(changed(permafrost, (b) => b.stages.forEach((s) => (s.tree = [1])))).toContain("another tree than builds-ref.json was made of");
  });
  test("a comparison, or a thing of one variant, in a guide of one", () => {
    expect(changed(permafrost, (b) => (delete b.variants.rich, (b.compare = [{ what: b.name, start: b.name, rich: b.name }])))).toContain('compare: no "rich" to compare with');
    expect(changed(permafrost, (b) => (delete b.variants.rich, (b.stages[0]!.links[0]!.only = "start")))).toContain('act1: "only" in a guide of one variant');
    expect(changed(permafrost, (b) => ((b.variants.rich = b.name), delete b.compare))).toContain("compare: empty");
  });
  test("a key the format does not have", () => {
    expect(changed(deadeye, (b) => ((b as unknown as Record<string, unknown>).video = "x"))).toContain('"video" is not of the format');
  });
});

test("credits with nothing to say are whole; a guide to go on with needs its author, title and link", () => {
  expect(changed(deadeye, (b) => b.credits.forEach((c) => delete c.note))).toBe("");
  const next = { author: "A", title: "B", link: "https://example.com/b" };
  expect(changed(deadeye, (b) => (b.next = next))).toBe("");
  expect(changed(deadeye, (b) => (b.next = { ...next, link: "b" }))).toContain("next: an author, a title and a link");
});

test("a guide whose author does not say which passives to take, and ends with the campaign, is whole", () => {
  const b = guides.find((g) => !saysPassives(g.b))!.b;
  expect(b.stages.at(-1)!.acts.length).toBeGreaterThan(0);
  expect(faults(b)).toBe("");
  expect(notesOf(b, refs[b.game], campaigns[b.game]).join()).toContain("does not say which");
});

test("what an author's guide does not say is no fault, and is not shown", () => {
  const theirs = guides.find(({ b }) => b.stages.some((s) => s.tree && treeOf(s.tree).unordered))!.b;
  expect(changed(theirs, (b) => {
    for (const s of b.stages) {
      delete s.ready;
      delete s.wrong;
      s.steps = [];
      s.gear = s.gear.map(({ instead: _, ...g }) => g);
    }
    [b.first, b.why, b.mechanics] = [[], [], []];
  })).toBe("");
  const s = structuredClone(theirs.stages[0]!);
  expect(readyOf({ ...s, ready: { before: s.goal, have: [] }, wrong: [] })).toBeNull();
  expect(readyOf({ ...s, ready: { have: [{ text: s.goal }] } })).not.toBeNull();
});

test("the passives a stage names are numbered as the author takes them, and not at all where that is not said", () => {
  for (const { b } of guides.filter((g) => g.b.stages.every((s) => s.tree)))
    for (const s of b.stages) {
      const turns = turnsOf(b, refs[b.game], s, "start");
      const { nodes, unordered } = treeOf(s.tree!);
      if (unordered) expect(turns.size).toBe(0);
      const at = [...turns.keys()].map((n) => nodes.indexOf(refs[b.game].passives[n]!.node));
      expect(at).toEqual([...at].sort((x, z) => x - z));
      expect([...turns.values()]).toEqual(at.map((_, i) => i + 1));
    }
});

test("a way through the tree that is not the author's is said", () => {
  expect(notesOf({ ...permafrost, stages: permafrost.stages.map(({ tree: _, ...s }) => s) }, refs.poe2, campaigns.poe2).join()).toContain("not the author's");
});

describe.skipIf(!process.env.POB_DIR || !process.env.POB2_DIR)("an author's tree", () => {
  // the shortest way of a guide as if an author had taken it: the same way has to come out
  for (const [id, dir] of [["poe1-juggernaut-boneshatter", process.env.POB_DIR!], ["poe2-sorceress-frost-wall", process.env.POB2_DIR!]] as const) {
    const was = guides.find((g) => g.b.id === id)!.b;
    test(was.game, async () => {
      const { dataOf, refOf } = await import("../../../../scripts/leveling-builds.mjs");
      const data = dataOf(was.game, dir);
      const b = structuredClone(was);
      delete b.variants.rich;
      for (const s of b.stages) {
        delete s.tree;
        s.passives = shownIn(s.passives, "start").map(({ only: _, ...p }) => p);
      }
      const plain = refOf(b.game, data, [b]).routes[b.id];
      const had = new Set<number>();
      for (const s of b.stages) {
        for (const id of plain.refunded.start[s.id] ?? []) had.delete(id);
        for (const id of plain.taken.start[s.id]) had.add(id);
        const nodes = [...had, ...(plain.masteries.start[s.id] ?? []).map((m: number[]) => m[0]!)];
        const sets = plain.sets?.start[s.id];
        s.tree = sets ? { nodes, sets } : nodes;
      }
      const sorted = (x: Record<string, number[]>) => Object.entries(x).filter(([, ids]) => ids.length).map(([k, ids]) => [k, [...ids].sort()]);
      const { routes } = refOf(b.game, data, [b]);
      for (const part of ["taken", "refunded"] as const) expect(sorted(routes[b.id][part].start)).toEqual(sorted(plain[part].start));
      expect(routes[b.id].taken.rich).toEqual(routes[b.id].taken.start);

      const wrong = (change: (nodes: number[], b: Build) => void) => {
        const copy = structuredClone(b);
        const t = copy.stages[0]!.tree!;
        change(Array.isArray(t) ? t : t.nodes, copy);
        const said: string[] = [];
        refOf(b.game, data, [copy], (m: { kind: string; name: string; why: string }) => said.push(`${m.kind} ${m.name}: ${m.why}`));
        return said.join("\n");
      };
      expect(wrong(() => {})).toBe("");
      expect(wrong((nodes) => nodes.push(1))).toContain("no passive of the tree has this id");
      // a cluster jewel's are none of the tree's, and no fault
      expect(wrong((nodes, x) => x.stages.forEach((s) => (Array.isArray(s.tree!) ? s.tree! : s.tree!.nodes).push(CLUSTER + 7)))).toBe("");
      expect(wrong((nodes) => nodes.push(plain.start))).toContain("a class's start");
      expect(wrong((nodes) => nodes.shift())).toContain("nothing the character has leads to it");
      const named = refOf(b.game, data, [b]).passives[b.stages.at(-1)!.passives.find((p) => !p.anoint && !p.set)!.names[0]!].node;
      expect(wrong((_, x) => { const s = x.stages.at(-1)!; const t = s.tree!; const nodes = Array.isArray(t) ? t : t.nodes; nodes.splice(nodes.indexOf(named), 1); })).toContain("not in its tree");
    }, 60000);
  }
});

test("a text's names", () => {
  expect(piecesOf("Take {gem:Ice Shot}, then go")).toEqual(["Take ", { kind: "gem", name: "Ice Shot" }, ", then go"]);
  expect(namedIn("{area:1_1_2} and {area:1_1_2}")).toHaveLength(1);
  expect(wordsIn({ en: "a", "zh-rCN": "甲" }, "zh-rTW")).toBe("甲");
  expect(wordsIn({ en: "a", "zh-rCN": "甲" }, "ko-KR")).toBe("a");
});

test("the stage a character is at", () => {
  expect(stageAt(deadeye, 1, "1").id).toBe("act1");
  // behind in levels, the act says; past the campaign, the level
  expect(stageAt(deadeye, 20, "3").id).toBe("act3");
  expect(stageAt(deadeye, 60, "8").id).toBe("act3");
  expect(stageAt(deadeye, 72, undefined).id).toBe("maps");
  expect(stageAt(deadeye, 97, undefined).id).toBe("mid");
  expect(stageAt(deadeye, null, undefined).id).toBe("act1");
  // an act the guide does not cover: the level says
  expect(stageAt(permafrost, 55, "unknown").id).toBe("act5");
});

test("a stage's steps in an area", () => {
  expect(stepsIn(deadeye.stages[1]!, "start", "1_2_9").map((s) => s.id)).toEqual(["alira"]);
  expect(stepsIn(deadeye.stages[1]!, "start", "1_1_2")).toEqual([]);
});

test("what is searched on the trade site", () => {
  const { gems } = refs.poe1;
  expect(gemSearch("poe1", "Trinity", gems.Trinity!)).toEqual({ type: "Trinity Support" });
  expect(gemSearch("poe1", "Barrage Support", gems["Barrage Support"]!)).toEqual({ type: "Barrage Support" });
  expect(gemSearch("poe1", "Lightning Arrow", gems["Lightning Arrow"]!)).toEqual({ type: "Lightning Arrow" });
  expect(gemSearch("poe2", "Ice Bite I", refs.poe2.gems["Ice Bite I"]!)).toEqual({ type: "Ice Bite I" });
  const boots = shownIn(deadeye.stages[2]!.gear, "start").find((g) => g.search?.category === "armour.boots")!;
  const { query, sort } = JSON.parse(searchJson(gearSearch(refs.poe1, boots.search!, 33)));
  expect(sort).toEqual({ price: "asc" });
  expect(query.status).toEqual({ option: "securable" });
  expect(query.filters.req_filters.filters.lvl).toEqual({ max: 33 });
  expect(query.stats[0]).toEqual({ type: "count", value: { min: 2 }, filters: [{ id: "explicit.stat_2250533757" }, { id: "pseudo.pseudo_total_life" }, { id: "pseudo.pseudo_total_elemental_resistance" }] });
  expect(gearSearch(refs.poe1, boots.search!, null).filters).not.toHaveProperty("req_filters");
});

test("the act a class first has a gem in", () => {
  const { gems } = refs.poe1;
  expect(gemAct(campaigns.poe1, gems["Manaforged Arrows"]!.offered, "Ranger")).toBe("1");
  expect(gemAct(campaigns.poe1, gems["Returning Projectiles"]!.offered, "Ranger")).toBe("4");
  // made anew by the game, still offered by its first id
  expect(gems["Arctic Armour"]!.offered).not.toBe(gems["Arctic Armour"]!.id);
  expect(gemAct(campaigns.poe1, gems["Arctic Armour"]!.offered, "Ranger")).toBe("2");
  // another form of a gem has that gem's id, and is not what the quest gives
  expect(gems["Elemental Hit of the Spectrum"]).toMatchObject({ transfigured: true });
  expect(gemAct(campaigns.poe1, gems["Elemental Hit of the Spectrum"]!.offered, "Ranger")).toBeNull();
});

// ---- what its page is made of (guide-page.ts)

describe("a stage's page", () => {
  for (const { b } of guides)
    test(b.id, () => {
      const ref = refs[b.game];
      for (const v of VARIANTS) {
        for (const s of b.stages) {
          const part = treePart(b, ref, s, v, 900, 340);
          expect(part.height).toBeLessThanOrEqual(340);
          // what the stage asks for is in the picture, taken in it
          const now = part.named.filter((n) => n.state !== "later").map((n) => n.name);
          const had = takenBy(b, ref.routes[b.id]!, s, v).had;
          for (const n of shownIn(s.passives, v).filter((p) => !p.anoint).flatMap((p) => p.names)) if (!had.includes(ref.passives[n]!.node)) expect(now, `${s.id} ${n}`).toContain(n);
          for (const row of sheetOf(b, ref, s, v)) for (const p of row) expect(p.item || p.at === "jewel" || s.tree, `${s.id} ${p.at}`).toBeTruthy();
        }
        expect(goneGems(b, b.stages[0]!, v)).toEqual([]);
        expect(newGems(b, b.stages[0]!, v).length).toBeGreaterThan(2);
      }
    });
});

test("what a stage refunds is gone from it on, with its mastery's place kept to those still had", () => {
  const route = refs.poe1.routes[deadeye.id]!;
  const id = (n: string) => refs.poe1.passives[n]!.node;
  const by = (stage: string) => {
    const { had, now } = takenBy(deadeye, route, deadeye.stages.find((s) => s.id === stage)!, "start");
    return [...had, ...now];
  };
  expect(by("maps")).toContain(id("Precise Technique"));
  for (const stage of ["crit", "mid"]) for (const n of ["Precise Technique", "Point Blank"]) expect(by(stage)).not.toContain(id(n));
  expect(new Set(by("mid")).size).toBe(by("mid").length);
  expect(route.masteries.start.act2).toBeUndefined();
  expect(route.masteries.start.act3).toHaveLength(5);
  expect(pobXml(deadeye, refs.poe1, "start", deadeye.stages[0]!, (s) => s.id)).toMatch(/title="act3"[^>]* masteryEffects="\{\d+,\d+\}/);
});

test("a stage's main skills, in the sockets they are pressed from", () => {
  const at = (id: string) => deadeye.stages.find((s) => s.id === id)!;
  const rest = ["Mirage Archer", "Trinity", "Elemental Damage with Attacks", "Added Cold Damage", "Returning Projectiles"];
  // the one that leads no link takes the first link's place
  expect(mainGems(at("maps"), "start")).toEqual({ clear: ["Elemental Hit of the Spectrum", ...rest], boss: ["Tornado Shot", ...rest] });
  expect(mainGems(at("mid"), "start")!.boss).toBeNull();
  for (const { b } of guides) for (const s of b.stages) for (const v of ["start", "rich"] as const) expect(mainGems(s, v), `${b.id} ${s.id} ${v}`).not.toBeNull();
  const support = structuredClone(deadeye);
  support.stages[0]!.main = [{ clear: "Pierce" }];
  expect(faultsOf(support, refs.poe1, campaigns.poe1, terms).join()).toContain("Pierce is the main skill and a support");
});

test("what a stage asks for, as it is read", () => {
  expect(targetsOf(undefined)).toEqual([]);
  const source = { en: "a", "zh-rCN": "甲" };
  expect(targetsOf({ resist: { fire: 75, chaos: 0 }, life: 3500, suppress: 98, mana: 110, manaUses: 5, accuracyOverLife: true, dps: { value: 1200000, stat: "CombinedDPS", pob: "2.69.1" }, source })).toEqual([
    { key: "fire", value: "75%" },
    { key: "chaos", value: "0%" },
    { key: "life", value: "3,500" },
    { key: "suppress", value: "98%" },
    { key: "mana", value: "110" },
    { key: "manaUses", value: "5" },
    { key: "accuracyOverLife", value: "" },
    { key: "dps", value: "1,200,000" },
  ]);
  expect(authorsOf(deadeye)).toEqual(["ksc小波"]);
});

test("a build code holds its text as zlib reads it, also past one block of it", () => {
  for (const text of ["", "<a>冰</a>", pobXml(permafrost, refs.poe2, "rich", permafrost.stages[0]!, (s) => s.name["zh-rCN"]), "x".repeat(140000)])
    expect(inflateSync(Buffer.from(pobCode(text), "base64url")).toString("utf8")).toBe(text);
  expect(gemLevel(refs.poe1, "Lightning Arrow", 1)).toBe(1);
  expect(gemLevel(refs.poe1, "Lightning Arrow", 100)).toBe(20);
});

test("the vendor's search says each thing once", () => {
  expect(merchantSearch(["to Fire Resistance|to Cold Resistance", "Adds.*to.*Cold Damage", "to Cold Resistance", "increased Speed"])).toBe('"to (Fire|Cold) Resistance|Adds.*to.*Cold Damage|increased Speed"');
  expect(merchantSearch(["附加.*物理伤害|附加.*基础物理伤害", "火焰抗性|冰霜抗性"])).toBe('"附加.*物理伤害|(火焰|冰霜)抗性"');
});

test("a guide checked for an earlier version says so by itself", () => {
  const now = { poe1: { patch: "3.31" }, poe2: { patch: "1.1" } };
  expect(behind({ game: "poe1", patch: "3.30" }, now)).toBe("3.31");
  expect(behind({ game: "poe1", patch: "3.31.0" }, now)).toBe(null);
  expect(behind({ game: "poe2", patch: "1.0.10" }, now)).toBe("1.1");
  expect(behind({ game: "poe2", patch: "1.2" }, now)).toBe(null);
});

describe("the equipment board", () => {
  test("no place lies over another, and each has what the stage wants there, by its turn", () => {
    for (const { b } of guides)
      for (const s of b.stages)
        for (const v of VARIANTS) {
          const cells = boardOf(b, refs[b.game], s, v);
          for (const [i, c] of cells.entries()) {
            expect(c.x >= 0 && c.y >= 0 && c.x + c.w <= BOARD.w && c.y + c.h <= BOARD.h).toBe(true);
            for (const o of cells.slice(i + 1)) expect(c.x < o.x + o.w && o.x < c.x + c.w && c.y < o.y + o.h && o.y < c.y + c.h).toBe(false);
            if (c.gear) expect(shownIn(s.gear, v)[c.order - 1]).toBe(c.gear);
            else expect([c.order, c.item]).toEqual([0, null]);
          }
          // nothing the stage asks for is left off it but jewels, which are worn in the tree
          for (const g of shownIn(s.gear, v)) if (g.at.some((x) => x !== "jewel")) expect(cells.some((c) => c.gear === g) || shownIn(s.gear, v).some((o) => o !== g && o.at.some((x) => g.at.includes(x)))).toBe(true);
        }
  });
});

describe("the game's words a guide shows", () => {
  test("no line of a passive has a place left to fill in, or the data's marks", () => {
    for (const game of ["poe1", "poe2"] as const)
      for (const [name, p] of Object.entries(words[game].passives))
        for (const line of [p.name, ...statLines(refs[game].passives[name]!.stats, p.stats)]) expect(/[{}[\]]/.test(line) ? `${name}: ${line}` : "").toBe("");
  });

  test("a stat the tree wraps over two lines is read as one", () => {
    expect(statLines(["Bolts have 30% chance to not", "expend Ammunition", "10% increased Damage"], ["有 30% 几率", "不消耗弹药", null])).toEqual(["有 30% 几率不消耗弹药", "10% increased Damage"]);
    expect(statLines(["Bolts have 30% chance to not", "expend Ammunition"], [])).toEqual(["Bolts have 30% chance to not expend Ammunition"]);
  });

  test("a step starts with its area, when it names one first", () => {
    expect(stepOf("{area:G1_2}：击败贝拉。")).toEqual({ area: "G1_2", text: "击败贝拉。" });
    expect(stepOf("打 {area:G1_2} 前")).toEqual({ area: null, text: "打 {area:G1_2} 前" });
  });
});
