import { expect, test } from "bun:test";
import type { Campaign } from "../campaign";
import { gameIdOf, gemSources } from "../gems";
import { parseLine, parseLog } from "../log";
import { actTimes, advance, bestRun, emptyProgress, played } from "../progress";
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
  expect(events[1]).toEqual({ kind: "area", at: at(20, 8, 30), id: "G1_1", level: 1 });
  expect(events[2]).toEqual({ kind: "level", at: at(20, 12, 16), name: "阿布锐眼", className: "游侠", level: 2 });
  expect(events[8]).toEqual({ kind: "slain", at: at(20, 35), name: "阿布锐眼" });
});

test("reads the official client's English messages, and others' by their shape", () => {
  expect(parseLine("2025/09/11 20:12:16 1 a [INFO Client 1] : Abu (Witch) is now level 12")).toMatchObject({ name: "Abu", className: "Witch", level: 12 });
  expect(parseLine("2025/09/11 20:12:16 1 a [INFO Client 1] : Abu has been slain.")).toMatchObject({ kind: "slain", name: "Abu" });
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
  expect(run.splits.map((s) => s.act)).toEqual(["1", "2"]);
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

test("going back to the first area is no new run; a new character's first level is", () => {
  const line = (t: string, text: string) => `2025/09/11 ${t} 1 a [INFO Client 1] ${text}`;
  const area = (t: string, id: string, level: number) => line(t, `Generating level ${level} area "${id}" with seed 1`);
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
  expect(POE2.acts.map((a) => a.act)).toEqual(["1", "2", "3", "4", "I1", "I2", "I3"]);
  expect(POE2.areas.G1_1.name["zh-rCN"]).toBe("污流河畔");
  for (const c of [POE1, POE2]) for (const a of Object.values(c.areas)) for (const l of ["zh-rCN", "zh-rTW", "ko-KR"] as const) expect(a.name[l]).toBeTruthy();
});

test("a build's gems: the first quest and vendor for its class, Tencent's own rewards on Tencent's realm only", () => {
  const gems = [
    { id: "Metadata/Items/Gems/SupportGemArcaneSurge", name: "Arcane Surge Support", support: true },
    { id: "Metadata/Items/Gems/SkillGemFireball", name: "Fireball", support: false },
    { id: "Metadata/Items/Gems/SkillGemFireballAltX", name: "Fireball of Splitting", support: false },
    { id: "Metadata/Items/Gems/SupportGemMinionDamage", name: "Minion Damage Support", support: true },
  ];
  const witch = gemSources(POE1, gems, "Witch", false);
  expect(witch.map((s) => s.gem.name)).toEqual(["Fireball", "Arcane Surge Support", "Minion Damage Support", "Fireball of Splitting"]);
  expect(witch[0].vendor).toMatchObject({ quest: "a1q1", npc: "Nessa" });
  expect(witch[3].act).toBe(Infinity);
  // a Templar is given Minion Damage by Tencent's The Root of the Problem only
  const official = gemSources(POE1, gems, "Templar", false).find((s) => s.gem.name === "Minion Damage Support")!;
  const tencent = gemSources(POE1, gems, "Templar", true).find((s) => s.gem.name === "Minion Damage Support")!;
  expect(official.reward).toBeUndefined();
  expect(tencent.reward).toMatchObject({ quest: "a2q9", tencent: true });
});

test("a gem of Path of Building's is known by the game's id; a transfigured one by its own", () => {
  expect(gameIdOf("Metadata/Items/Gems/SkillGemSupportFasterAttacks", "Metadata/Items/Gems/SupportGemFasterAttack")).toBe("Metadata/Items/Gems/SupportGemFasterAttack");
  expect(gameIdOf("Metadata/Items/Gems/SkillGemFireballAltX", "Metadata/Items/Gems/SkillGemFireball")).toBe("Metadata/Items/Gems/SkillGemFireballAltX");
  expect(gameIdOf("Metadata/Items/Gems/SkillGemFireball", "Metadata/Items/Gems/SkillGemFireball")).toBe("Metadata/Items/Gems/SkillGemFireball");
});
