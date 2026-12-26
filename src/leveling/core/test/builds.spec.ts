// The build guides shipped (src/leveling/builds/*.json) against what the game's data says (data/builds-ref.json) and the
// campaign; with POB_DIR and POB2_DIR set, that data against the installed Path of Building.
import { describe, expect, test } from "bun:test";
import { readdirSync, readFileSync } from "node:fs";
import { join } from "node:path";
import { inflateSync } from "node:zlib";
import { type Build, faultsOf, gearSearch, gemAct, gemSearch, namedIn, piecesOf, type Refs, searchJson, shownIn, stageAt, stepsIn, type Terms, type GemNotes, VARIANTS, wordsIn } from "../builds";
import { gemLevel, goneGems, newGems, pobCode, pobXml, sheetOf, treePart } from "../guide-page";
import type { Campaign } from "../campaign";

const leveling = join(import.meta.dir, "../..");
const json = <T>(file: string) => JSON.parse(readFileSync(join(leveling, file), "utf8")) as T;
const files = readdirSync(join(leveling, "builds")).filter((f) => f.endsWith(".json"));
const refs = json<Refs>("data/builds-ref.json");
const campaigns = { poe1: json<Campaign>("data/poe1.json"), poe2: json<Campaign>("data/poe2.json") };
const terms = json<Terms>("data/terms.json");
const guides = files.map((f) => ({ f, b: json<Build>(`builds/${f}`) }));
const deadeye = guides.find((g) => g.b.id === "poe1-deadeye-ice-shot")!.b;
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
      expect(`${b.id}.json`).toBe(f);
      expect(faults(b)).toBe("");
      // listed, so the app loads it
      expect(readFileSync(join(leveling, "build-choice.ts"), "utf8")).toContain(`"./builds/${f}?url"`);
    });
  }

  test.skipIf(!process.env.POB_DIR || !process.env.POB2_DIR)("the reference is what Path of Building's data makes", async () => {
    const { makeRefs } = await import("../../../../scripts/leveling-builds.mjs");
    expect(makeRefs({ poe1: process.env.POB_DIR, poe2: process.env.POB2_DIR })).toEqual(refs);
  });
});

test("every gem of a guide is said in plain words, in both languages; every term is", () => {
  const notes = json<GemNotes>("data/gem-notes.json");
  for (const game of ["poe1", "poe2"] as const) for (const g of Object.keys(refs[game].gems)) expect(notes[game][g]?.en && notes[game][g]?.["zh-rCN"], `${game} ${g}`).toBeTruthy();
  for (const [k, w] of Object.entries(terms)) expect(w.name.en && w.name["zh-rCN"] && w.text.en && w.text["zh-rCN"], k).toBeTruthy();
});

describe("a fault is found", () => {
  test("a gem the game does not have", () => {
    expect(changed(deadeye, (b) => (b.stages[0]!.links[0]!.gems[0] = "Ice Shoot"))).toContain("gem: Ice Shoot is not in the game's data");
  });
  test("a gem before its level, or before the act that gives it", () => {
    expect(changed(deadeye, (b) => (b.stages[0]!.links[0]!.gems[1] = "Trinity"))).toContain("Trinity asks for level 18");
    expect(changed(deadeye, (b) => (b.stages[1]!.links[0]!.gems[1] = "Returning Projectiles"))).toContain("Returning Projectiles is first had in act 4");
    expect(changed(permafrost, (b) => b.stages[0]!.links.push({ gems: ["Berserk"], role: b.name }))).toContain("Berserk asks for level");
  });
  test("a link that cannot be: a gem twice, a support first, too many sockets", () => {
    expect(changed(deadeye, (b) => b.stages[0]!.links[0]!.gems.push("Momentum"))).toContain("a gem twice");
    expect(changed(permafrost, (b) => b.stages[0]!.links[0]!.gems.reverse())).toContain("a skill, then its supports");
    expect(changed(deadeye, (b) => b.stages.at(-1)!.links.push(...b.stages.at(-1)!.links))).toContain("a character has 24 sockets");
  });
  test("stages that leave a gap, an act or a variant out", () => {
    expect(changed(deadeye, (b) => (b.stages[1]!.from = 14))).toContain("the one before ends at 12");
    expect(changed(deadeye, (b) => b.stages[4]!.acts.pop())).toContain("no stage of act 10");
    expect(changed(deadeye, (b) => b.stages[0]!.gear.forEach((g) => (g.only = "start")))).toContain("gear: none in the variant rich");
  });
  test("a text of one language, or that names another thing in it", () => {
    expect(changed(deadeye, (b) => (b.summary["zh-rCN"] = ""))).toContain("no zh-rCN text");
    expect(changed(deadeye, (b) => (b.stages[0]!.goal["zh-rCN"] = "拿到 {gem:Ice Shot}"))).toContain("in Chinese");
    expect(changed(deadeye, (b) => (b.stages[0]!.steps[0]!.text = { en: "{area:9_9_9}", "zh-rCN": "{area:9_9_9}" }))).toContain("area: 9_9_9");
  });
  test("a unique with nothing in its place, a place that is none, a stage with nothing to check", () => {
    expect(changed(permafrost, (b) => delete b.stages[0]!.gear.find((g) => g.uniques)!.instead)).toContain('no "instead"');
    expect(changed(permafrost, (b) => (b.stages[0]!.gear[0]!.at = []))).toContain('"at" is not a place');
    expect(changed(permafrost, (b) => (b.stages[0]!.ready.have = []))).toContain("ready: none in the variant start");
    expect(changed(permafrost, (b) => (b.first = b.first.filter((f) => f.only === "rich")))).toMatch(/^$|first: none in the variant start/);
    expect(changed(permafrost, (b) => (b.ascend[0]!.stage = "act9"))).toContain("no stage act9");
  });
  test("a key the format does not have", () => {
    expect(changed(deadeye, (b) => ((b as unknown as Record<string, unknown>).video = "x"))).toContain('"video" is not of the format');
  });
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
  expect(stageAt(deadeye, 60, "8").id).toBe("act6");
  expect(stageAt(deadeye, 72, undefined).id).toBe("maps");
  expect(stageAt(deadeye, 97, undefined).id).toBe("late");
  expect(stageAt(deadeye, null, undefined).id).toBe("act1");
  // an act the guide does not cover: the level says
  expect(stageAt(permafrost, 55, "unknown").id).toBe("act5");
});

test("a stage's steps in an area", () => {
  expect(stepsIn(deadeye.stages[0]!, "start", "1_1_2a").map((s) => s.id)).toEqual(["tidal"]);
  expect(stepsIn(deadeye.stages[0]!, "start", "1_1_2")).toEqual([]);
});

test("what is searched on the trade site", () => {
  const { gems } = refs.poe1;
  expect(gemSearch("poe1", "Trinity", gems.Trinity!)).toEqual({ type: "Trinity Support" });
  expect(gemSearch("poe1", "Ice Shot", gems["Ice Shot"]!)).toEqual({ type: "Ice Shot" });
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
  expect(gemAct(campaigns.poe1, gems["Manaforged Arrows"]!.id, "Ranger")).toBe("1");
  expect(gemAct(campaigns.poe1, gems["Returning Projectiles"]!.id, "Ranger")).toBe("4");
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
          for (const n of shownIn(s.passives, v).filter((p) => !p.anoint).flatMap((p) => p.names)) expect(now, `${s.id} ${n}`).toContain(n);
          for (const row of sheetOf(b, ref, s, v)) for (const p of row) expect(p.item || p.at === "jewel", `${s.id} ${p.at}`).toBeTruthy();
        }
        expect(goneGems(b, b.stages[0]!, v)).toEqual([]);
        expect(newGems(b, b.stages[0]!, v).length).toBeGreaterThan(2);
      }
    });
});

test("a build code holds its text as zlib reads it, also past one block of it", () => {
  for (const text of ["", "<a>冰</a>", pobXml(permafrost, refs.poe2, "rich", permafrost.stages[0]!, (s) => s.name["zh-rCN"]), "x".repeat(140000)])
    expect(inflateSync(Buffer.from(pobCode(text), "base64url")).toString("utf8")).toBe(text);
  expect(gemLevel(refs.poe1, "Ice Shot", 1)).toBe(1);
  expect(gemLevel(refs.poe1, "Ice Shot", 100)).toBe(20);
});
