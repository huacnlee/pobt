import { expect, test } from "bun:test";
import type { Campaign } from "../campaign";
import { COMPASS_SCRIPT, CompassError, difficultyOf, finalTrial, inLab, type LabRun, nextOnRoute, parseCompass, placeOnCompass, readPageMessage, roomNames, routeOf } from "../lab";
import { parseLog } from "../log";
import { advance, emptyProgress } from "../progress";
import poe1 from "../../data/poe1.json";
import labyrinth from "../../data/labyrinth.json";

const NAMES = (labyrinth as { areas: Record<string, { en: string }> }).areas;
const english = (id: string) => NAMES[id]?.en;

// A compass of a Merciless Labyrinth as poelab writes it (its ids and numbers strings): three sections, each ending in
// an Aspirant's Trial; two rooms of the same name beside the first; a dead end; a secret passage.
const room = (id: number, name: string, x: number, y: number, exits: Record<string, number>, contents: string[] = []) => ({
  name,
  areacode: "",
  id: String(id),
  x: String(x),
  y: String(y),
  contents,
  content_directions: [],
  exits: Object.fromEntries(Object.entries(exits).map(([d, to]) => [d, String(to)])),
});
const COMPASS = JSON.stringify({
  difficulty: "Merciless",
  date: "2026-12-09",
  weapon: "TwoSwords",
  phase1: "Idols",
  phase2: "ChargeDisruptors",
  trap1: "FurnaceTraps",
  trap2: "NoTrap",
  rooms: [
    room(1, "estate walkways", 40, 128, { N: 2, NE: 3 }, ["silver-key"]),
    room(2, "sanitorium passage", 140, 60, { NE: 4 }, ["darkshrine"]),
    room(3, "sanitorium passage", 140, 196, { NE: 4 }, ["golden-key"]),
    room(4, "aspirant's trial", 244, 128, { NW: 5 }),
    room(5, "basilica passage", 311, 128, { NE: 6, N: 7 }),
    room(6, "sanitorium halls", 414, 128, { NE: 8 }, ["argus"]),
    room(7, "domain enclosure", 345, 40, {}, ["silver-door", "Trap gauntlet"]),
    room(8, "aspirant's trial", 518, 128, { NW: 9 }),
    room(9, "basilica halls", 590, 128, { NE: 10, C: 11 }),
    room(10, "estate crossing", 690, 128, { NE: 12 }, ["golden-door"]),
    room(11, "mansion annex", 650, 40, { C: 9 }, ["darkshrine"]),
    room(12, "aspirant's trial", 793, 128, {}),
  ],
});

const run = (...ids: [string, number][]): LabRun => ({ at: 0, rooms: ids.map(([id, seed], i) => ({ id, seed, at: i })) });

test("reads poelab's compass: its difficulty, day, rooms, doors, secret passages and contents", () => {
  const c = parseCompass(COMPASS);
  expect(c.difficulty).toBe("Merciless");
  expect(c.date).toBe("2026-12-09");
  expect(c.rooms.length).toBe(12);
  expect(c.rooms[0]).toEqual({
    id: "1",
    name: "estate walkways",
    x: 40,
    y: 128,
    exits: [1, 2],
    secret: [],
    doors: [
      { dir: "N", to: 1 },
      { dir: "NE", to: 2 },
    ],
    contents: ["silver-key"],
    trial: false,
  });
  expect(c.rooms[3].trial).toBe(true);
  expect(c.rooms[8].secret).toEqual([10]);
  expect(c.rooms[8].exits).toEqual([9]);
  // numbers as numbers, as some copies of it have them
  expect(parseCompass('{"difficulty":"uber","rooms":[{"id":1,"name":"Estate Path","x":38,"y":128,"exits":{},"contents":[]}]}').rooms[0]).toMatchObject({ id: "1", name: "estate path", x: 38 });
});

test("what is no compass is told", () => {
  const code = (text: string) => {
    try {
      parseCompass(text);
      return null;
    } catch (e) {
      return e instanceof CompassError ? e.key : String(e);
    }
  };
  expect(code("<!DOCTYPE html><html>Just a moment...</html>")).toBe("notJson");
  expect(code('{"rooms":[]}')).toBe("noDifficulty");
  expect(code('{"difficulty":"Normal","rooms":[]}')).toBe("noRooms");
  expect(code('{"difficulty":"Normal","rooms":[{"id":"1","name":"estate path","x":"a","y":"1","exits":{}}]}')).toBe("badRoom");
});

test("what poelab's page posts: the compass it asked for, why not, or no link on it", () => {
  const page = readPageMessage(JSON.stringify({ kind: "compass", url: "https://www.poelab.com/wp-content/labfiles/x.json", text: COMPASS }));
  expect(page.kind === "compass" && page.compass.difficulty).toBe("Merciless");
  expect(readPageMessage(JSON.stringify({ kind: "compass", url: "x", text: "<!DOCTYPE html>Just a moment..." }))).toEqual({ kind: "error", key: "notJson" });
  expect(readPageMessage(JSON.stringify({ kind: "error", url: "x", message: "TypeError: Failed to fetch" }))).toEqual({ kind: "error", key: "fetchFailed" });
  expect(readPageMessage(JSON.stringify({ kind: "none" }))).toEqual({ kind: "none" });
  expect(readPageMessage("not json")).toEqual({ kind: "error", key: "notJson" });
});

test("the script run in poelab's page finds the compass link and asks the page for it", async () => {
  // a page as poelab's: its layout, the compass file linked under it, the site's API links (not a compass)
  const posted: string[] = [];
  const asked: string[] = [];
  const links = ["https://www.poelab.com/wp-json/wp/v2/pages/1.json", "https://www.poelab.com/wp-content/labfiles/2026-12-09_merciless.json"];
  const g = globalThis as Record<string, unknown>;
  const saved = { window: g.window, location: g.location, document: g.document, fetch: g.fetch };
  g.window = { nsh: { postMessage: (d: string) => posted.push(d) } };
  g.location = { href: "https://www.poelab.com/riikv" };
  g.document = { addEventListener: () => {}, querySelectorAll: () => links.map((href) => ({ href })), body: null };
  g.fetch = (url: string) => {
    asked.push(url);
    return Promise.resolve({ text: () => Promise.resolve(COMPASS) });
  };
  try {
    new Function(COMPASS_SCRIPT)();
    await new Promise((r) => setTimeout(r, 0));
  } finally {
    Object.assign(g, saved);
  }
  expect(asked).toEqual([links[1]]);
  const page = readPageMessage(posted[0]);
  expect(page.kind === "compass" && page.compass.rooms.length).toBe(12);
});

test("the Labyrinth's areas, by their ids", () => {
  expect(inLab("Labyrinth_Airlock")).toBe(true);
  expect(inLab("3_Labyrinth_OH_branch_door")).toBe(true);
  expect(inLab("EndGame_Labyrinth_trials_lava_#")).toBe(false);
  expect(inLab("1_Labyrinth_AirlockClean")).toBe(false);
  expect(inLab("1_1_1")).toBe(false);
  expect(difficultyOf("2_Labyrinth_OH_branch")).toBe("Cruel");
  expect(difficultyOf("EndGame_Labyrinth_boss_1")).toBe("Uber");
  // the game's names of its rooms, as the compass words them
  expect(english("3_Labyrinth_OH_quad_#")).toBe("Estate Crossing");
  expect(english("3_Labyrinth_boss_2_end_#")).toBe("Aspirant's Trial");
});

// A run of Tencent's client's log (2026-11-21), its rooms as the game made them: the same ids on every realm.
const LOG = `2026/11/21 12:44:54 10599296 54aef36d [DEBUG Client 17712] Generating level 33 area "Labyrinth_Airlock" with seed 1559929976
2026/11/21 12:46:07 10671781 54aef36d [DEBUG Client 17712] Generating level 68 area "3_Labyrinth_OH_branch_door" with seed 1963727259
2026/11/21 12:47:32 10756812 54aef36d [DEBUG Client 17712] Generating level 68 area "3_Labyrinth_P_straight_bottleneck" with seed 3876787479
2026/11/21 12:48:07 10792625 54aef36d [DEBUG Client 17712] Generating level 68 area "3_Labyrinth_boss_2" with seed 3444300559
2026/11/21 12:48:44 10828843 54aef36d [DEBUG Client 17712] Generating level 68 area "3_Labyrinth_RT_straight_bottleneck" with seed 683548796
2026/11/21 12:51:32 10997234 54aef36d [DEBUG Client 17712] Generating level 68 area "3_Labyrinth_P_branch_bottleneck_2" with seed 3367947023
2026/11/21 12:51:58 11023515 54aef36d [DEBUG Client 17712] Generating level 68 area "3_Labyrinth_boss_2" with seed 1248304786
2026/11/21 12:52:37 11062578 54aef36d [DEBUG Client 17712] Generating level 68 area "3_Labyrinth_RT_branch_bottleneck_1" with seed 1962097706
2026/11/21 12:53:22 11107218 54aef36d [DEBUG Client 17712] Generating level 68 area "3_Labyrinth_OH_quad_#" with seed 864786766
2026/11/21 12:54:04 11148890 54aef36d [DEBUG Client 17712] Generating level 68 area "3_Labyrinth_boss_2_end_#" with seed 1109625219
2026/11/21 12:55:15 11220343 54aef36d [DEBUG Client 17712] Generating level 69 area "2_10_town" with seed 1`;

test("the log's run of the Labyrinth: from its plaza, each room with its seed", () => {
  const progress = advance(emptyProgress(), parseLog(LOG), poe1 as Campaign);
  expect(progress.lab?.rooms.map((r) => r.id)).toEqual([
    "3_Labyrinth_OH_branch_door",
    "3_Labyrinth_P_straight_bottleneck",
    "3_Labyrinth_boss_2",
    "3_Labyrinth_RT_straight_bottleneck",
    "3_Labyrinth_P_branch_bottleneck_2",
    "3_Labyrinth_boss_2",
    "3_Labyrinth_RT_branch_bottleneck_1",
    "3_Labyrinth_OH_quad_#",
    "3_Labyrinth_boss_2_end_#",
  ]);
  expect(progress.lab?.rooms[0].seed).toBe(1963727259);
  // a new plaza, a new run
  const again = advance(progress, parseLog('2026/11/22 10:00:00 1 a [DEBUG Client 1] Generating level 33 area "Labyrinth_Airlock" with seed 5'), poe1 as Campaign);
  expect(again.lab?.rooms).toEqual([]);
});

test("follows the run on the compass: the first room from the plaza, then the rooms beside, each section's trial", () => {
  const c = parseCompass(COMPASS);
  const lab = advance(emptyProgress(), parseLog(LOG), poe1 as Campaign).lab!;
  const place = placeOnCompass(c, lab, english);
  // of the two Sanitorium Passages beside the first room, the first is taken
  expect(place.path).toEqual([0, 1, 3, 4, 5, 7, 8, 9, 11]);
  expect(place.current).toBe(11);
  expect(place.visited.sort((a, b) => a - b)).toEqual([0, 1, 3, 4, 5, 7, 8, 9, 11]);
  // the player told it was the other one: the run goes on from there
  const told = placeOnCompass(c, lab, english, { 1: 2 });
  expect(told.path.slice(0, 3)).toEqual([0, 2, 3]);
  // nothing yet: in the plaza
  expect(placeOnCompass(c, { at: 0, rooms: [] }, english)).toEqual({ path: [], current: null, visited: [] });
});

test("a room gone back to is the one of its seed; another of its name is the one not been to", () => {
  const c = parseCompass(COMPASS);
  const place = placeOnCompass(c, run(["3_Labyrinth_OH_branch_door", 1], ["3_Labyrinth_P_straight_bottleneck", 2], ["3_Labyrinth_OH_branch_door", 1], ["3_Labyrinth_P_straight_bottleneck", 3]), english);
  expect(place.path).toEqual([0, 1, 0, 2]);
});

test("a room not beside the last is not told, until the player tells it or its name is the compass's only one", () => {
  const c = parseCompass(COMPASS);
  const place = placeOnCompass(c, run(["3_Labyrinth_OH_branch_door", 1], ["3_Labyrinth_DG_quad", 2], ["3_Labyrinth_P_straight_bottleneck", 3], ["3_Labyrinth_OH_quad_#", 4]), english);
  // Domain Crossing is on no room of it; then two Sanitorium Passages, either; then the only Estate Crossing
  expect(place.path).toEqual([0, null, null, 9]);
  expect(place.current).toBe(9);
  expect(placeOnCompass(c, run(["3_Labyrinth_OH_branch_door", 1], ["3_Labyrinth_DG_quad", 2]), english, { 1: 1 }).current).toBe(1);
});

test("the way from the first room to Izaro: the fewest rooms, by doors and secret passages", () => {
  const c = parseCompass(COMPASS);
  expect(finalTrial(c)).toBe(11);
  expect(routeOf(c)).toEqual([0, 1, 3, 4, 5, 7, 8, 9, 11]);
  expect(nextOnRoute(routeOf(c), null)).toBe(0);
  expect(nextOnRoute(routeOf(c), 4)).toBe(5);
  expect(nextOnRoute(routeOf(c), 6)).toBeNull();
  // from a room off the way: its own way on
  expect(routeOf(c, 2)).toEqual([2, 3, 4, 5, 7, 8, 9, 11]);
});

test("a room's name of a difficulty, in Tencent's words of that difficulty", () => {
  const areas = (labyrinth as { areas: Record<string, { en: string; "zh-rCN": string }> }).areas;
  // Sanitorium Passage is 病栋小径 in the Merciless lab, 病栋过道 in the others
  expect(roomNames(areas, "Merciless").get("sanitoriumpassage")?.["zh-rCN"]).toBe("病栋小径");
  expect(roomNames(areas, "Uber").get("sanitoriumpassage")?.["zh-rCN"]).toBe("病栋过道");
  expect(roomNames(areas, "Normal").get("aspirantstrial")?.["zh-rCN"]).toBe("升华试炼");
});
