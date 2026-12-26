import { expect, test } from "bun:test";
import { type Campaign, placeOf, placesOf } from "../campaign";
import { parseLine, parseLog } from "../log";
import { actTimes, advance, bestRun, emptyProgress, played, runOf } from "../progress";
import { safeZone, xpMultiplier, xpRating } from "../xp";
import poe1 from "../../data/poe1.json";
import poe2 from "../../data/poe2.json";

const POE1 = poe1 as Campaign;
const POE2 = poe2 as Campaign;
const at = (h: number, m: number, s = 0) => new Date(2025, 8, 11, h, m, s).getTime();

// Lines of Tencent's Path of Exile 2 client's log (流放之路：降临), as it writes them.
const TENCENT = `2025/09/11 20:06:55 ***** LOG FILE OPENING *****
2025/09/11 20:08:30 1037453500 6205380e [DEBUG Client 42196] Generating level 1 area "G1_1" with seed 561932116
2025/09/11 20:12:16 1037679140 8d73817b [INFO Client 42196] : 阿布锐眼（游侠）目前等级： 2
2025/09/11 20:14:42 1037824828 6205380e [DEBUG Client 42196] Generating level 15 area "G1_town" with seed 1
2025/09/11 20:17:48 1038011421 6205380e [DEBUG Client 42196] Generating level 2 area "G1_2" with seed 3975195688
2025/09/11 20:21:39 ***** LOG FILE OPENING *****
2025/09/11 20:22:04 1038267421 6205380e [DEBUG Client 215820] Generating level 2 area "G1_2" with seed 3975195688
2025/09/11 20:23:59 1038381859 8d73817b [INFO Client 215820] : 阿布锐眼（游侠）目前等级： 3
2025/09/11 20:35:00 1040995031 8d73817b [INFO Client 215820] : 阿布锐眼 被击败了。
2025/09/11 20:35:01 1040995031 8d73817b [INFO Client 215820] : 使用物品失败： 此物品无法再新增任何属性。
2025/09/11 20:50:00 1040995031 6205380e [DEBUG Client 215820] Generating level 16 area "G2_1" with seed 1
2025/09/11 21:00:00 1040995031 6205380e [DEBUG Client 215820] Generating level 65 area "G_Endgame_Town" with seed 1`;

test("reads the areas, levels, deaths and starts of the game; not the other messages", () => {
  const events = parseLog(TENCENT);
  expect(events.map((e) => e.kind)).toEqual(["start", "area", "level", "area", "area", "start", "area", "level", "slain", "area", "area"]);
  expect(events[1]).toEqual({ kind: "area", at: at(20, 8, 30), id: "G1_1", level: 1, seed: 561932116 });
  expect(events[2]).toEqual({ kind: "level", at: at(20, 12, 16), name: "阿布锐眼", className: "游侠", level: 2 });
  expect(events[8]).toEqual({ kind: "slain", at: at(20, 35), name: "阿布锐眼" });
});

test("reads the official client's English messages, and others' by their shape", () => {
  expect(parseLine("2025/09/11 20:12:16 1 a [INFO Client 1] : Abu (Witch) is now level 12")).toMatchObject({ name: "Abu", className: "Witch", level: 12 });
  expect(parseLine("2025/09/11 20:12:16 1 a [INFO Client 1] : Abu has been slain.")).toMatchObject({ kind: "slain", name: "Abu" });
  expect(parseLine("2025/09/13 00:38:39 1 a [INFO Client 1] : 阿布锐眼 被 污秽女王 击败了。")).toMatchObject({ kind: "slain", name: "阿布锐眼" });
  expect(parseLine("2025/09/11 20:12:16 1 a [INFO Client 1] : 아부 (위치) 레벨 12에 도달했습니다")).toMatchObject({ name: "아부", className: "위치", level: 12 });
  // a player's message: a name before its ": "
  expect(parseLine("2025/09/11 20:12:16 1 a [INFO Client 1] #Abu: Abu (Witch) is now level 12")).toBeNull();
  expect(parseLine("2025/09/11 20:12:16 1 a [INFO Client 1] : AFK mode is now ON.")).toBeNull();
});

test("a run: its character, its acts, its deaths, the game's closed time left out, and its end", () => {
  const progress = advance(emptyProgress(), parseLog(TENCENT), POE2);
  expect(progress.runs.length).toBe(1);
  const run = progress.runs[0];
  expect(run.character).toBe("阿布锐眼");
  expect(run.level).toBe(3);
  expect(run.deaths).toBe(1);
  // the town past the campaign's end is Act 6's
  expect(run.splits.map((s) => s.act)).toEqual(["1", "2", "6"]);
  expect(run.pauses).toEqual([[at(20, 17, 48), at(20, 21, 39)]]);
  expect(run.endedAt).toBe(at(21, 0));
  // 20:08:30 to 21:00, less the 3 min 51 s closed
  expect(played(run, Date.now())).toBe(at(21, 0) - at(20, 8, 30) - (at(20, 21, 39) - at(20, 17, 48)));
  const acts = actTimes(run, Date.now());
  expect(acts[0]).toEqual({ act: "1", reached: 0, spent: at(20, 50) - at(20, 8, 30) - (at(20, 21, 39) - at(20, 17, 48)) });
  expect(acts[1].spent).toBe(10 * 60 * 1000);
  expect(progress.area).toMatchObject({ id: "G_Endgame_Town" });
  expect(bestRun(progress.runs)).toBe(run);
});

test("left for long: the time with no event counts as a pause", () => {
  const log = `2025/09/11 10:00:00 1 a [DEBUG Client 1] Generating level 1 area "G1_1" with seed 1
2025/09/11 10:01:00 1 a [INFO Client 1] : Abu (Witch) is now level 2
2025/09/11 12:01:00 1 a [DEBUG Client 1] Generating level 2 area "G1_2" with seed 1`;
  const run = advance(emptyProgress(), parseLog(log), POE2).runs[0];
  expect(run.pauses).toEqual([[at(10, 1), at(12, 1)]]);
  expect(played(run, at(12, 2))).toBe(2 * 60 * 1000);
});

const line = (t: string, text: string) => `2025/09/11 ${t} 1 a [INFO Client 1] ${text}`;
const area = (t: string, id: string, level: number) => line(t, `Generating level ${level} area "${id}" with seed 1`);

test("going back to the first area is no new run; a new character's first level is", () => {
  const log = [
    area("10:00:00", "1_1_1", 1),
    line("10:01:00", ": Abu (Witch) is now level 2"),
    area("10:02:00", "1_1_town", 13),
    area("10:03:00", "1_1_1", 1),
    line("10:04:00", ": Abu (Witch) is now level 3"),
    area("10:05:00", "1_1_2", 2),
    line("10:06:00", ": Abu (Witch) is now level 9"),
    area("10:07:00", "1_1_1", 1),
    line("10:08:00", ": Abu (Witch) is now level 10"),
    area("10:09:00", "1_2_1", 13),
    area("11:00:00", "1_1_1", 1),
    line("11:01:00", ": Bob (Ranger) is now level 2"),
  ].join("\n");
  const progress = advance(emptyProgress(), parseLog(log), POE1);
  expect(progress.runs.map((r) => [r.character, r.level])).toEqual([
    ["Abu", 10],
    ["Bob", 2],
  ]);
  expect(progress.runs[0].visited).toContain("1_1_2");
  expect(progress.runs[0].splits.map((s) => s.act)).toEqual(["1", "2"]);
  expect(progress.character).toBe("Bob");
});

test("back in the first area with a character already played: where it goes from there is its run's", () => {
  const events = parseLog(
    [
      area("10:00:00", "G1_1", 1),
      line("10:05:00", ": Aa (Ranger) is now level 2"),
      area("10:06:00", "G1_town", 15),
      line("10:07:00", ": Aa (Ranger) is now level 12"),
      area("10:08:00", "G1_1", 1),
      area("10:09:00", "G1_town", 15),
      area("10:10:00", "G2_1", 16),
      line("10:12:00", ": Aa (Ranger) is now level 13"),
    ].join("\n"),
  );
  const p = advance(emptyProgress(), events, poe2 as unknown as Campaign);
  expect(p.runs.length).toBe(1);
  expect(p.runs[0].visited).toEqual(["G1_1", "G1_town", "G2_1"]);
  expect(p.runs[0].splits.map((s) => s.act)).toEqual(["1", "2"]);
  expect([p.runs[0].level, p.runs[0].startedAt]).toEqual([13, at(10, 0)]);
});

test("the experience penalty: none in the safe zone, less beyond it", () => {
  expect(safeZone(1)).toBe(3);
  expect(safeZone(32)).toBe(5);
  expect(xpMultiplier(10, 13)).toBe(1);
  expect(xpMultiplier(10, 7)).toBe(1);
  expect(xpMultiplier(20, 10)).toBeCloseTo(Math.pow(25 / (25 + Math.pow(6, 2.5)), 1.5), 10);
  expect(xpMultiplier(60, 2)).toBe(0.01);
  expect(xpRating(10, 12)).toBe("best");
  expect(xpRating(10, 9)).toBe("fine");
  expect(xpRating(10, 5)).toBe("low");
  expect(xpRating(10, 15)).toBe("high");
});

test("the campaign: its acts' areas in their names, each language", () => {
  expect(POE1.acts.map((a) => a.act)).toEqual(["1", "2", "3", "4", "5", "6", "7", "8", "9", "10"]);
  expect(POE1.areas["1_1_1"].name).toEqual({ en: "The Twilight Strand", "zh-rCN": "绝望岩滩", "zh-rTW": "絕望岩灘", "ko-KR": "황혼의 해안" });
  expect(POE2.acts.map((a) => a.act)).toEqual(["1", "2", "3", "4", "5", "6"]);
  expect(POE2.areas.G1_1.name["zh-rCN"]).toBe("污流河畔");
  for (const c of [POE1, POE2]) for (const a of Object.values(c.areas)) for (const l of ["zh-rCN", "zh-rTW", "ko-KR"] as const) expect(a.name[l]).toBeTruthy();
});

test("Path of Exile 2's areas made again, a league's missions, and those gone from the game", () => {
  const { acts, areas } = POE2;
  // each act's areas and missions are of it, once each, none another id of a place or gone
  const listed = acts.flatMap((a) => [...a.areas, ...(a.missions ?? [])].map((id) => [a.act, id]));
  expect(new Set(listed.map(([, id]) => id)).size).toBe(listed.length);
  for (const [act, id] of listed) expect([areas[id].act, areas[id].of, areas[id].gone]).toEqual([act, undefined, undefined]);
  for (const a of acts) expect([areas[a.areas[0]].town, (a.missions ?? []).every((id) => areas[id].mission)]).toEqual([true, true]);
  // every other area is a place's other id, or gone
  const known = new Set(listed.map(([, id]) => id));
  for (const [id, a] of Object.entries(areas)) if (!known.has(id)) expect(a.gone || known.has(a.of!)).toBe(true);
  expect(placeOf(POE2, "G4_8b")).toBe("G4_8a");
  expect(placesOf(POE2, ["G4_8b", "G4_8a", "nowhere"])).toEqual(new Set(["G4_8a", "nowhere"]));
});

test("an old log through the areas gone from Path of Exile 2 is read: they are of no act", () => {
  const log = [area("10:00:00", "G1_1", 1), line("10:01:00", ": Abu (Witch) is now level 2"), area("10:02:00", "G4_town", 53), area("10:03:00", "P1_1", 54), area("10:04:00", "G_Endgame_Town", 65)].join("\n");
  const [run] = advance(emptyProgress(), parseLog(log), POE2).runs;
  expect(run.visited).toContain("P1_1");
  expect(run.splits.map((s) => s.act)).toEqual(["1", "4", "6"]);
  expect(run.endedAt).not.toBeNull();
  expect(POE2.areas.P1_1.name["zh-rCN"]).toBeTruthy();
});

import guide1 from "../../data/guide-poe1.json";
import guide2 from "../../data/guide-poe2.json";
import { guideFor, type GuideFile, pieces, plainText } from "../guide";

const G1 = guide1 as unknown as GuideFile;
const G2 = guide2 as unknown as GuideFile;

test("the guide to an area: its visit's, a flag's before it, in each language", () => {
  const first = guideFor(G1, "1_1_2", "1", 1, new Set())!;
  expect(first.objective?.en).toBe("Grab the waypoint (WP) and move on");
  expect(first.objective?.["zh-rCN"]).toContain("传送点");
  // back on the Coast once the Submerged Passage was reached: the flag's guide
  const flagged = guideFor(G1, "1_1_2", "1", 1, new Set(["act1_submergedpassage_enter"]))!;
  expect(flagged.objective?.ja).not.toBe(first.objective?.ja);
  // a second visit with nothing of its own to show falls back on the first's
  expect(guideFor(G1, "1_1_2", "1", 2, new Set())?.objective?.ja).toBe(first.objective?.ja);
});

test("an act's own guide to an area of another (Aspirants' Plaza in Act 4), and an act's route", () => {
  const act4 = guideFor(G1, "Labyrinth_Airlock", "4", 1, new Set());
  const act8 = guideFor(G1, "Labyrinth_Airlock", "8", 1, new Set());
  expect(act4).not.toBeNull();
  expect(act8?.objective?.ja).not.toBe(act4?.objective?.ja);
  const usual = guideFor(G1, "1_3_15", "3", 1, new Set(), "standard");
  const library = guideFor(G1, "1_3_15", "3", 1, new Set(), "library_detour");
  expect(library?.objective?.ja).not.toBe(usual?.objective?.ja);
});

test("Path of Exile 2's flags: a boss speaking, in Tencent's words too", () => {
  const log = `2025/09/13 00:30:00 1 a [DEBUG Client 1] Generating level 1 area "G1_1" with seed 1
2025/09/13 00:31:00 1 a [INFO Client 1] : 阿布（游侠）目前等级： 2
2025/09/13 00:38:21 1 a [INFO Client 1] 污秽女王: 我的孩子们求我把你当成宠物留下
2025/09/13 00:39:00 1 a [DEBUG Client 1] Generating level 22 area "G2_2" with seed 1`;
  const run = advance(emptyProgress(), parseLog(log), POE2, G2.flags).runs[0];
  expect(run.flags).toContain("act3_queenfilth_dead");
  // Traitor's Passage the first time
  expect(run.flags).toContain("act2_traitor_clear");
  expect(run.visits.G2_2).toBe(1);
});

test("visits count an area entered from another; not the same again", () => {
  const area = (t: string, id: string) => `2025/09/11 ${t} 1 a [DEBUG Client 1] Generating level 2 area "${id}" with seed 1`;
  const log = [area("10:00:00", "1_1_1"), area("10:01:00", "1_1_2"), area("10:02:00", "1_1_2"), area("10:03:00", "1_1_town"), area("10:04:00", "1_1_2"), area("10:05:00", "1_1_3"), area("10:06:00", "1_1_2")].join("\n");
  const run = advance(emptyProgress(), parseLog(log), POE1, G1.flags).runs[0];
  expect(run.visits["1_1_2"]).toBe(2);
});

test("a guide's text in pieces: its colours, marks and lines; plain for speech", () => {
  const text = "▸[boss]Kill the boss, go to [town]<span style='color:#dddd44'>town</span>\n▸Done";
  expect(pieces(text)).toEqual([
    { text: "▸", color: undefined },
    { mark: "boss" },
    { text: "Kill the boss, go to ", color: undefined },
    { mark: "town" },
    { text: "town", color: "#dddd44" },
    { br: true },
    { text: "▸Done", color: undefined },
  ]);
  expect(plainText(text)).toBe("Kill the boss, go to  town\nDone");
});

test("the run of the character playing: none when the last one is another's, or the log starts later", () => {
  const progress = emptyProgress();
  expect(runOf(progress)).toBeUndefined();
  const line = (at: string, rest: string) => `2026/12/20 ${at} 1039 6205380e ${rest}`;
  const area = (at: string, id: string, level: number) => line(at, `[DEBUG Client 1] Generating level ${level} area "${id}" with seed 7`);
  const levelled = (at: string, name: string, level: number) => line(at, `[INFO Client 1] : ${name} (Ranger) is now level ${level}`);
  advance(progress, parseLog([area("20:00:00", "G1_1", 1), levelled("20:01:00", "One", 2), area("20:02:00", "G1_town", 1)].join("\n")), poe2 as unknown as Campaign);
  expect(runOf(progress)?.visited).toEqual(["G1_1", "G1_town"]);
  advance(progress, parseLog([levelled("20:03:00", "Other", 40), area("20:04:00", "G3_1", 33)].join("\n")), poe2 as unknown as Campaign);
  expect(runOf(progress)).toBeUndefined();
});
