// Path of Exile 2's six acts as a player goes through them: what the guide says to do in each area, where the page says
// to go next and the order of the map are one, in every language; and the guide's sentences are whole.
import { expect, test } from "bun:test";
import facts2 from "../../data/facts-poe2.json";
import guide2 from "../../data/guide-poe2.json";
import poe2 from "../../data/poe2.json";
import { actRoute, lastingIn, planAct } from "../act-route";
import type { Campaign, Lang } from "../campaign";
import { areaLinks, type Facts } from "../facts";
import { type GuideFile, guideFor, textIn } from "../guide";
import { goesTo, linesOf, stepsOf } from "../steps";

const campaign = poe2 as unknown as Campaign;
const facts = facts2 as unknown as Facts;
const file = guide2 as unknown as GuideFile;
const LANGS: Lang[] = ["en", "zh-rCN", "zh-rTW", "ko-KR"];
const GO = /前往|返回|이동|\b(?:go|head|return|take)\b/i;

/** The areas an objective says to go to, line by line. */
const goals = (text: string, act: string) =>
  linesOf(areaLinks(campaign, act)(text)).flatMap((line) => {
    const words = line.map((p) => ("text" in p ? p.text : "")).join("");
    const to = line.flatMap((p) => ("to" in p && p.to ? [p.to] : []));
    return GO.test(words) && to.length ? [to] : [];
  });

test("the guide's last place to go is the next one, in every area, however far the player is in it", () => {
  const wrong: string[] = [];
  const before = new Set<string>();
  for (const { act } of campaign.acts) {
    const route = actRoute(campaign, facts, act)!;
    for (const [i, s] of route.entries()) {
      // the first time through, as the log has it; then each thing that may be done by then
      const sofar = new Set([...before, ...route.slice(0, i + 1).map((x) => x.id)]);
      const entered = [...Object.entries(file.flags.enter), ...Object.entries(file.flags.first)].filter(([, ids]) => ids.some((id) => sofar.has(id))).map(([k]) => k);
      const entry = file.areas[s.id] as { flags?: Record<string, unknown> } | undefined;
      for (const flags of [entered, ...Object.keys(entry?.flags ?? {}).map((k) => k.split("+"))])
        for (const lang of LANGS) {
          const g = guideFor(file, s.id, act, 1, new Set(flags));
          const last = goals(textIn(g?.objective ?? g?.summary, lang), act).at(-1);
          // back to the same area after an errand in the town
          if (!last || last.includes(s.id)) continue;
          // a trial that may be left for later
          if (last.every((id) => facts.areas[id].trial && facts.areas[id].optional)) continue;
          // the areas before the one it says are behind them
          const places = last.map((id) => route.findIndex((x) => x.id === id)).filter((k) => k >= 0);
          const been = new Set([...before, ...route.slice(0, places.length ? Math.max(i + 1, Math.min(...places)) : i + 1).map((x) => x.id)]);
          const plan = planAct(campaign, facts, act, s.id, been);
          // the last area of an act may say the next act's town and where to go from there
          const town = plan.next && campaign.areas[plan.next].act !== act && campaign.areas[plan.next].town ? facts.areas[plan.next].to : [];
          if (!last.some((id) => id === plan.next || id === plan.from || town.includes(id))) wrong.push(`${s.id} [${flags}] ${lang}: ${last} but next is ${plan.next} from ${plan.from}`);
        }
    }
    for (const s of route) before.add(s.id);
  }
  expect(wrong).toEqual([]);
  // the Halani Gates looked into first: shut, and on to the quarry, as the guide says then
  expect(planAct(campaign, facts, "2", "G2_3", new Set(["G2_1", "G2_town", "G2_3"])).next).toBe("G2_10_1");
});

test("the first time through an act: next is each area of the map in turn, and what the head leaves out is said beside it", () => {
  const been = new Set<string>();
  for (const { act } of campaign.acts) {
    const route = actRoute(campaign, facts, act)!;
    for (const [i, s] of route.entries()) {
      been.add(s.id);
      const plan = planAct(campaign, facts, act, s.id, been);
      if (route[i + 1]) expect(plan.next).toBe(route[i + 1].id);
      else expect(campaign.areas[plan.next ?? ""]?.act).not.toBe(act);
      expect([...plan.missed]).toEqual([]);
      // from an area they are in, have been to, or the act's town
      if (route[i + 1]) expect(been.has(plan.from!)).toBe(true);
      // the steps shown lose only lines that go to the next area or to the one it is entered from
      const g = guideFor(file, s.id, act, 1, new Set());
      const said = new Set([plan.next, plan.from].filter((x) => x !== undefined));
      const all = areaLinks(campaign, act)(textIn(g?.objective, "zh-rCN"));
      for (const line of linesOf(all)) if (line.length && !goesTo(line).every((id) => said.has(id))) expect(JSON.stringify(stepsOf(all, said))).toContain(JSON.stringify(line.at(-1)).slice(1, -1));
    }
  }
});

test("a gift that stays is on the way, before what its area goes on to", () => {
  for (const { act, areas } of campaign.acts) {
    const route = actRoute(campaign, facts, act)!;
    const place = (id: string) => route.findIndex((s) => s.id === id);
    for (const { area } of lastingIn(facts, areas)) expect(`${area} ${place(area) >= 0}`).toBe(`${area} true`);
    for (const [i, s] of route.entries()) if (s.gift && s.from && !campaign.areas[s.from].town) for (const x of route) if (x.from === s.from && !x.gift && !s.via) expect(`${s.id} before ${x.id}: ${i < place(x.id)}`).toBe(`${s.id} before ${x.id}: true`);
  }
});

test("a step that only goes to an area names it so that the page finds it", () => {
  const wrong: string[] = [];
  for (const [key, text] of Object.entries(file.texts)) {
    if (!/poe2\/.*objective$/.test(key)) continue;
    for (const lang of LANGS)
      for (const line of (text[lang] ?? "").replace(/<[^>]+>/g, "").split("\n")) {
        const to = /^\s*[•·]?\s*(?:Go to (?:the )?|前往)(.+?)$|^\s*[•·]?\s*(.+?)(?:으로|로) 이동$/.exec(line);
        const name = to?.[1] ?? to?.[2];
        if (name && campaign.acts.some((a) => a.areas.some((id) => campaign.areas[id].name[lang] === name))) wrong.push(`${key} ${lang}: ${line}`);
      }
  }
  expect(wrong).toEqual([]);
});

test("the guide's sentences are whole, and in the reader's language", () => {
  const texts = Object.entries(file.texts).filter(([k]) => /^(?:pobt\/)?poe2\//.test(k));
  const wrong: string[] = [];
  const known = new Set(["Esc", "SSF", "NPC"]);
  for (const [key, text] of texts) {
    const bare = (lang: Lang) => (text[lang] ?? "").replace(/<[^>]+>|\[[a-z_]+\]/g, "");
    for (const lang of LANGS.slice(1)) for (const [word] of bare(lang).matchAll(/[A-Za-z]{3,}/g)) if (!known.has(word)) wrong.push(`${key} ${lang}: ${word}`);
    // whom: a name after it
    for (const lang of ["zh-rCN", "zh-rTW"] as const) if (/救出(?=[后後，,。\s]|$)/m.test(bare(lang))) wrong.push(`${key} ${lang}: whom?`);
    if (/rescue (?:her|him|them)\b/.test(bare("en"))) wrong.push(`${key} en: whom?`);
    if (/열어 구출/.test(bare("ko-KR"))) wrong.push(`${key} ko-KR: whom?`);
  }
  expect(wrong).toEqual([]);
});
