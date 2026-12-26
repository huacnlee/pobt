// The guides' files for Path of Exile 2's build planner: read as the game's format has them, against the guide and the
// game's data; with POB2_DIR set, read back by what reads an author's file and compared with the guide too.
import { describe, expect, test } from "bun:test";
import { readdirSync, readFileSync } from "node:fs";
import { join } from "node:path";
import { type Build, piecesOf, type Refs, shownIn, type Terms, variantsOf, wordsIn } from "../builds";
import type { Campaign } from "../campaign";
import { setsOf, takenBy } from "../guide-page";
import { chapterFile, type Entry, filesOf, fnv, giverOf, levelsOf, type PlannerWords, wholeFile } from "../planner-file";

const leveling = join(import.meta.dir, "../..");
const json = <T>(file: string) => JSON.parse(readFileSync(join(leveling, file), "utf8")) as T;
const guides = readdirSync(join(leveling, "../../guides/poe2")).map((f) => json<Build>(`../../guides/poe2/${f}`));
const refs = json<Refs>("data/builds-ref.json").poe2;
const own = json<{ poe2: { gems: Record<string, { name: string }>; passives: Record<string, { name: string }>; uniques: Record<string, string>; bases: Record<string, string> } }>("data/builds-words.json").poe2;
const terms = json<Terms>("../../guides/terms.json");
const campaign = json<Campaign>("data/poe2.json");

function words(lang: "en" | "zh-rCN"): PlannerWords {
  const zh = lang !== "en";
  const item = (n: string) => (zh ? (own.uniques[n] ?? own.bases[n]!) : n);
  const passive = (n: string) => (zh ? own.passives[n]!.name : n);
  const name = (r: { kind: string; name: string }) => {
    if (r.kind === "term") return wordsIn(terms[r.name]!.name, lang);
    if (r.kind === "area") return wordsIn(campaign.areas[r.name]!.name as never, lang);
    if (r.kind === "passive") return passive(r.name);
    return r.kind === "gem" ? (zh ? own.gems[r.name]!.name : r.name) : item(r.name);
  };
  return { lang, item, passive, plain: (w) => piecesOf(wordsIn(w, lang)).map((p) => (typeof p === "string" ? p : name(p))).join("") };
}
interface Planner {
  name: string;
  author: string;
  link: string;
  description: string;
  ascendancy: string;
  passives: Entry[];
  skills: Entry[];
  inventory_slots: Entry[];
}
const LISTS = ["passives", "skills", "inventory_slots"] as const;
const FIELDS: Record<string, string> = { id: "string", weapon_set: "number", inventory_id: "string", slot_x: "number", slot_y: "number", level_interval: "object", unique_name: "string", additional_text: "string", support_skills: "object" };
const SLOTS = ["Weapon1", "Offhand1", "Weapon2", "Offhand2", "Helm1", "Amulet1", "Ring1", "Ring2", "Gloves1", "Boots1", "Belt1", "BodyArmour1", "Flask1", "Charm1"];
const shownAt = (p: Planner, level: number) => {
  const at = (list: Entry[]) => list.filter((e) => !e.level_interval || (e.level_interval[0] <= level && level <= e.level_interval[1])).map(({ level_interval: _, ...e }) => e);
  return { passives: at(p.passives), skills: at(p.skills), inventory_slots: at(p.inventory_slots) };
};
const all = guides.flatMap((b) => (["en", "zh-rCN"] as const).flatMap((lang) => variantsOf(b).map((v) => ({ b, lang, v }))));

test("the mark's sum is the app's", () => expect(fnv("冰喷 POBT")).toBe("9c32e365"));

describe("a guide's files", () => {
  for (const { b, lang, v } of all)
    test(`${b.id} ${v} ${lang}`, () => {
      const w = words(lang);
      const whole = wholeFile(b, refs, v, w);
      const chapters = b.stages.map((s) => chapterFile(b, refs, v, w, s));
      const names = [whole, ...chapters].map((f) => f.file);
      expect(new Set(names).size).toBe(names.length);
      // in order as a folder sorts them
      expect([...names.slice(1)].sort()).toEqual(names.slice(1));

      for (const f of [whole, ...chapters]) {
        const p = JSON.parse(f.text) as Planner;
        expect(f.file).toMatch(/^POBT [^\\/:*?"<>|]+\.build$/);
        expect(f.file).toBe(`${p.name.replace(/[\\/:*?"<>|]/g, "-")}.build`);
        expect(Object.keys(p)).toEqual(["name", "author", "link", "description", "ascendancy", ...LISTS]);
        for (const c of b.credits) expect(p.author).toContain(c.author);
        expect(p.link).toBe(b.credits[0]!.link);
        expect(p.ascendancy).toBe(refs.classes[b.ascendancy]!.id!);
        const mark = /\[POBT (\S+) ([0-9a-f]{8})\]/.exec(p.description)!;
        expect(fnv(f.text.replace(mark[0], `[POBT ${mark[1]} 00000000]`))).toBe(mark[2]!);
        for (const list of LISTS)
          for (const e of p[list]) {
            for (const [k, x] of Object.entries(e)) expect(typeof x, k).toBe(FIELDS[k]!);
            // braces are markup: each opens after a tag and closes
            expect((e.additional_text ?? "").replace(/<(b|rgb\(\d+, \d+, \d+\))>\{[^{}]+\}/g, "")).not.toMatch(/[{}<>]|undefined/);
          }
        for (const e of p.passives) expect(Object.values(refs.keys!)).toContain(e.id!);
        const gems = new Map(Object.values(refs.gems).map((g) => [g.id, g]));
        for (const e of p.skills) {
          expect(gems.get(e.id!)!.support).toBe(false);
          // a meta gem holds skills
          for (const s of e.support_skills ?? []) expect(gems.get(s.id)!.support || !!gems.get(e.id!)!.meta).toBe(true);
        }
        for (const e of p.inventory_slots) {
          expect(SLOTS).toContain(e.inventory_id!);
          if (e.unique_name) expect(refs.uniques).toHaveProperty([e.unique_name]);
        }
      }

      // the whole guide shows a character of each chapter what the chapter's own file does
      const p = JSON.parse(whole.text) as Planner;
      const order = (list: Entry[]) => list.map((e) => JSON.stringify(e)).sort();
      b.stages.forEach((s, i) => {
        const chapter = JSON.parse(chapters[i]!.text) as Planner;
        const levels = levelsOf(b, s);
        expect(!levels).toBe(!!s.when);
        if (levels) expect(levels[0]).toBeLessThanOrEqual(levels[1]);
        for (const level of levels ?? []) for (const list of LISTS) expect(order(shownAt(p, level)[list])).toEqual(order(chapter[list]));
        const { had, now } = takenBy(b, refs.routes[b.id]!, s, v);
        const taken = [...had, ...now, ...refs.routes[b.id]!.ascended[s.id]!].map((id) => refs.keys![id]!);
        const inSet = (n?: number) => chapter.passives.filter((e) => e.weapon_set === n).map((e) => e.id!).sort();
        expect(inSet()).toEqual([...new Set(taken)].sort());
        setsOf(refs.routes[b.id]!, s, v).forEach((ids, n) => expect(inSet(n + 1)).toEqual(ids.map((id) => refs.keys![id]!).sort()));
        const linked = Object.fromEntries(Object.entries(refs.gems).map(([n, g]) => [g.id, n]));
        expect(chapter.skills.map((e) => [e.id!, ...(e.support_skills ?? []).map((x) => x.id)].map((id) => linked[id]!))).toEqual(shownIn(s.links, v).map((l) => l.gems));
        // a skill of the ascendancy's is said to be one, and only once its passive is taken; a gem never is
        for (const [k, l] of shownIn(s.links, v).entries()) {
          const giver = giverOf(refs, l.gems[0]!);
          const text = chapter.skills[k]!.additional_text!;
          expect(/ascendancy passive|升华天赋「/.test(text)).toBe(!!giver);
          expect(/item you hold or wear|自带的技能/.test(text)).toBe(!!refs.gems[l.gems[0]!]!.worn);
          // whatever is no gem says so
          expect(/no gem of it|不用找宝石/.test(text)).toBe(refs.gems[l.gems[0]!]!.tier === 0);
          if (!giver) continue;
          expect(text).toContain(w.passive(giver));
          expect(refs.routes[b.id]!.ascended[s.id]!).toContain(refs.passives[giver]!.node);
        }
        // a place has one entry at a level
        const places = chapter.inventory_slots.map((e) => `${e.inventory_id}/${e.slot_x}`);
        expect(new Set(places).size).toBe(places.length);
        // every piece the chapter wants, and every unique, is said
        const said = chapter.inventory_slots.map((e) => e.additional_text).join("\n");
        for (const g of shownIn(s.gear, v)) {
          if (g.at.every((at) => at === "jewel")) continue;
          expect(said).toContain(w.plain(g.want).replace(/[{}]/g, ""));
          for (const u of g.uniques ?? []) expect(said).toContain(w.item(u, true));
        }
      });
      // the last with levels stays to the end; those with none are files of their own beside the whole guide's
      const timed = b.stages.filter((s) => !s.when);
      expect(levelsOf(b, timed.at(-1)!)![1]).toBe(100);
      expect(filesOf(b, refs, v, w).map((f) => f.file)).toEqual([whole.file, ...chapters.slice(timed.length).map((f) => f.file)]);
    });
});

test.skipIf(!process.env.POB2_DIR)("read back, they are the guide", async () => {
  const { dataOf } = await import("../../../../scripts/leveling-builds.mjs");
  const { indexOf, stageOfPlanner } = await import("../../../../.claude/skills/build-guide/read-source.mjs");
  const { stageChanges, stagesOfGuide } = await import("../../../../.claude/skills/build-guide/compare-source.mjs");
  const data = dataOf("poe2", process.env.POB2_DIR!);
  const index = indexOf(data);
  for (const { b, lang, v } of all) {
    const whole = wholeFile(b, refs, v, words(lang));
    stagesOfGuide(b, v, refs.routes[b.id], data).forEach((was: object, i: number) => {
      const s = b.stages[i]!;
      for (const read of [stageOfPlanner(chapterFile(b, refs, v, words(lang), s).text, index, s.id), ...(s.when ? [] : [stageOfPlanner(whole.text, index, s.id, s.from)])]) {
        expect(read.unknown).toEqual([]);
        // a unique's name is in the text, tested above; links that differ by nothing but their order pair as they are
        expect(stageChanges(was, read).filter((l: string) => !/ unique /.test(l))).toEqual([]);
      }
    });
  }
});
