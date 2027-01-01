import { expect, open, test } from "nsh/test";
import poe2Pictures from "./testdata/layouts-poe2.json";

// Exile UI's pictures of the areas' layouts, as its GitHub branches give them: their version, their list; each picture
// not found (shown as it fails).
const EXILE_UI: NonNullable<NonNullable<Parameters<typeof open>[1]>["network"]> = {
  "https://raw.githubusercontent.com/Lailloken/Exile-UI/layouts_2/version%202.json": { body: { version: 1 } },
  "https://raw.githubusercontent.com/Lailloken/Exile-UI/layouts_2/file-list%202.json": { body: poe2Pictures },
  "https://raw.githubusercontent.com/Lailloken/Exile-UI/layouts/version.json": { body: { version: 1 } },
  "https://raw.githubusercontent.com/Lailloken/Exile-UI/layouts/file-list.json": { body: { "1_1_2 1.jpg": 1, "1_1_2 2.jpg": 1, "1_1_2 6.jpg": 1, "1_1_2 6_1.jpg": 1, "1_1_2 6_2.jpg": 1 } },
  "https://raw.githubusercontent.com/Lailloken/Exile-UI/*.jpg": { status: 404, body: "" },
};

// Tencent's Path of Exile 2 client's log: a new character through Act 1 into Act 2.
const TENCENT = JSON.stringify([{ root: "src/leveling/testdata", log: "src/leveling/testdata/Client.txt", tencent: true }]);

// The game chosen in the title bar: Path of Exile 2, whatever the settings of the machine say.
const POE2 = JSON.stringify({ poe1_dir: null, poe2_dir: null, game: "Poe2", language: null });

// The realm chosen in the title bar: Tencent's, the log of whose client is shown.
const TENCENT_REALM = { "market.realm": JSON.stringify({ poe1: "tencent", poe2: "tencent-poe2" }) };

/** No picture of the game's (from a client or its site), whatever the machine has: `art` gives some. */
const pictures = (art = "{}") => ({ "Pob.levelingArt": () => art, "Pob.artLoad": () => undefined, "Pob.artUrls": '["",""]' });

const start = (logs: string, locale = "en", storage: Record<string, string> = TENCENT_REALM, width = 1280, art = "{}") =>
  open("./leveling.fixture.tsx", {
    locale,
    storage,
    width,
    height: 1400,
    platform: "windows",
    network: EXILE_UI,
    modules: { "pobt/native": { "Pob.levelingFind": () => logs, "Pob.settings": POE2, ...pictures(art) } },
  });

test("Path of Exile 2's six acts, on the official realm and Tencent's", async () => {
  const official = JSON.stringify([{ root: "src/leveling/testdata", log: "src/leveling/testdata/poe2-act5.txt", tencent: false }]);
  const app = await start(official, "en", { "market.realm": JSON.stringify({ poe1: "pc", poe2: "poe2" }) });
  await app.waitFor("Oriath Harbour", { timeout: 15000 });
  expect(app.texts()).toContain("Act 5 · Area level 54");
  expect(app.texts()).toContain("The Hideaway");
  // poenavi's guide to it: the boss, the steps
  await app.waitUntil(() => said(app).includes("Kill the boss “Odyg, the Watch Sergeant”"), { timeout: 15000 });
  expect(app.texts().some((s) => s.includes("A layout stretching far to the left"))).toBe(true);
  await app.press("id:leveling-about");
  await app.waitUntil(() => app.texts().some((s) => s.startsWith("The guide is poenavi's")), { timeout: 5000 });
  // the acts to choose from, a digit each, in a row
  const acts = (texts: string[]) => texts.join("|").includes("|1|2|3|4|5|6|") && !texts.join("|").includes("|6|7|");
  expect(acts(app.texts())).toBe(true);
  const tencent = await start(TENCENT);
  await tencent.waitFor("Vastiri Outskirts", { timeout: 15000 });
  expect(acts(tencent.texts())).toBe(true);
});

/** All a page says, the names within a line in their place. */
const said = (app: { texts: () => string[] }) => app.texts().join("");

test("a permanent reward passed by is said in the head and on the map, and only then", async () => {
  const lines = ["G1_1", "G1_town", "G1_4", "G1_5"].map((id, i) => `2026/12/20 20:10:0${i} 103970000${i} 6205380e [DEBUG Client 42196] Generating level ${i + 1} area "${id}" with seed ${5000 + i}`);
  const app = await open("./leveling.fixture.tsx", {
    locale: "en",
    storage: TENCENT_REALM,
    width: 1280,
    height: 1400,
    platform: "windows",
    network: EXILE_UI,
    modules: { "pobt/native": { "Pob.levelingFind": () => TENCENT, "Pob.levelingRead": (_log: string, from: string) => JSON.stringify({ next: 9, lines: from === "0" ? lines : [] }), "Pob.settings": POE2, ...pictures() } },
  });
  await app.waitFor("id:leveling-missed-gifts", { timeout: 15000 });
  expect(app.shows("label:+10% to Cold Resistance, Clearfell")).toBe(true);
  await app.press("label:+10% to Cold Resistance, Clearfell");
  await app.waitFor("Guide · Clearfell", { timeout: 5000 });
});

test("an item a guide names: its card as the pointer rests, its name copied by one press", async () => {
  const app = await start(TENCENT, "zh-CN");
  await app.waitFor("id:act-map", { timeout: 15000 });
  await app.press("text:1 >> nth=0");
  await app.waitFor("id:act-area-G1_11", { timeout: 5000 });
  await app.press("id:act-area-G1_11");
  await app.waitFor("攻略 · 猎场", { timeout: 5000 });
  await app.hover("text:未切割的辅助宝石 >> nth=0");
  await app.waitFor("id:copy-name", { timeout: 5000 });
  await app.press("id:copy-name");
  expect(String(await app.clipboard())).toBe("未切割的辅助宝石");
});

test("follows a log: the area, its guide and map, the act's route", async () => {
  const app = await start(TENCENT);
  await app.waitFor("Vastiri Outskirts", { timeout: 15000 });
  const texts = app.texts();
  expect(texts).toContain("Act 2 · Area level 16");
  // the route of the act it is in
  expect(texts).toContain("The Halani Gates");
  // poenavi's guide to the area, translated
  expect(said(app)).toContain("• Kill the boss “Rathbreaker”");
  // its layouts' map: Exile UI's pictures, its one start passed, the three layouts it may then be to pick from
  await app.waitFor("id:layout-1_1", { timeout: 5000 });
  expect(app.shows("id:layout-1_2")).toBe(true);
  expect(app.shows("id:layout-1_3")).toBe(true);
  expect(app.texts()).toContain("Further in: which looks like yours?");
  // Exile UI's Path of Exile 2 pictures are partly out of date, as its author says: said where the marks are
  expect(app.shows("id:map-legend")).toBe(false);
  await app.press("id:map-help");
  await app.waitFor("id:map-legend", { timeout: 3000 });
  expect(app.shows("id:map-hint-poe2")).toBe(true);
  await app.press("id:layout-1_2");
  await app.waitFor("id:layout-whole", { timeout: 3000 });
  expect(app.texts()).toContain("Layout 1 › 1_2");
  // back to the three
  await app.press("id:layout-back");
  await app.waitFor("id:layout-1_3", { timeout: 3000 });
  // the guide and the map side by side, under the bar of where the player is; the act's areas last
  const now = app.layout("id:leveling-now")!;
  const guide = app.layout("id:leveling-guide")!;
  const map = app.layout("id:leveling-map")!;
  const route = app.layout("id:leveling-route")!;
  expect(guide.y).toBeGreaterThanOrEqual(now.y + now.height);
  expect(map.y).toBe(guide.y);
  expect(map.x).toBeGreaterThanOrEqual(guide.x + guide.width);
  expect(route.y).toBeGreaterThanOrEqual(Math.max(guide.y + guide.height, map.y + map.height));
});

test("the overlay opens over the game, and closes", async () => {
  const app = await start(TENCENT);
  await app.waitFor("Vastiri Outskirts", { timeout: 15000 });
  expect(app.windowIds()).not.toContain("leveling-overlay");
  await app.press("label:Overlay");
  await app.waitUntil(() => app.windowIds().includes("leveling-overlay"), { timeout: 5000 });
  await app.waitUntil(() => app.texts().includes("Next: The Ardura Caravan"), { timeout: 5000 });
  await app.press("label:Close the overlay");
  await app.waitUntil(() => !app.windowIds().includes("leveling-overlay"), { timeout: 5000 });
});

test("the overlay's pictures and buttons, which drag it too, still take a press", async () => {
  const app = await start(TENCENT);
  await app.waitFor("id:layout-1_1", { timeout: 15000 });
  await app.press("label:Overlay");
  await app.waitUntil(() => app.windowIds().includes("leveling-overlay") && app.count("id:layout-1_2") === 2, { timeout: 5000 });
  await app.press("id:layout-1_2 >> nth=1");
  await app.waitUntil(() => app.count("id:layout-whole") === 2, { timeout: 3000 });
  await app.press("id:layout-back >> nth=1");
  await app.waitUntil(() => app.count("id:layout-1_3") === 2, { timeout: 3000 });
});

test("no log found: says where it looked, and how to add one", async () => {
  const app = await start("[]");
  await app.waitFor("No game log found", { timeout: 15000 });
  expect(app.texts().some((s) => s.includes("logs/Client.txt"))).toBe(true);
});

test("in Simplified Chinese, the areas are named as Tencent's client names them", async () => {
  const app = await start(TENCENT, "zh-CN");
  await app.waitFor("瓦斯提里外沿", { timeout: 15000 });
  const texts = app.texts();
  expect(texts).toContain("第 2 章 · 区域等级 16");
  expect(texts).toContain("哈拉尼之门");
  expect(texts).toContain("阿杜拉的商队");
  expect(said(app)).toContain("• 击败首领「摧寨魔」");
});

// GitHub out of reach, the page's map and the overlay's both waiting for the list: neither has the other ask again.
test("the maps' list out of reach: asked for once, and once more when the player asks", async () => {
  const app = await open("./leveling.fixture.tsx", {
    locale: "en",
    storage: { ...TENCENT_REALM, "leveling.settings": JSON.stringify({ overlay: true }) },
    width: 1280,
    height: 1400,
    platform: "windows",
    network: { "https://raw.githubusercontent.com/Lailloken/Exile-UI/*": { status: 404, body: "" } },
    modules: { "pobt/native": { "Pob.levelingFind": () => TENCENT, "Pob.settings": POE2, ...pictures() } },
  });
  const asked = () => app.requests().filter((r) => r.url.includes("Exile-UI")).length;
  await app.waitUntil(() => app.texts().some((s) => s.startsWith("The maps could not be got")), { timeout: 15000 });
  // the log is read every second: not asked again by that either
  await new Promise((r) => setTimeout(r, 3500));
  expect(asked()).toBe(1);
  await app.press("label:Try again >> nth=0");
  await new Promise((r) => setTimeout(r, 2500));
  expect(asked()).toBe(2);
});

// Path of Exile's The Coast: the starts it may have, the sixth with two layouts under it: the player picks theirs, down to
// the whole layout, and it stays picked for the same instance of the area.
test("the layout picked of an area is the map shown", async () => {
  const logs = JSON.stringify([{ root: "src/leveling/testdata", log: "src/leveling/testdata/poe1-coast.txt", tencent: false }]);
  const settings = JSON.stringify({ poe1_dir: null, poe2_dir: null, game: "Poe1", language: null });
  const app = await open("./leveling.fixture.tsx", {
    locale: "en",
    width: 1280,
    height: 1400,
    platform: "windows",
    network: EXILE_UI,
    modules: { "pobt/native": { "Pob.levelingFind": () => logs, "Pob.settings": settings, ...pictures() } },
  });
  await app.waitFor("The Coast", { timeout: 15000 });
  await app.waitFor("id:layout-6", { timeout: 5000 });
  expect(app.texts()).toContain("Which looks like your map where you came in?");
  await app.press("id:map-help");
  await app.waitFor("id:map-legend", { timeout: 3000 });
  expect(app.shows("id:map-hint-poe2")).toBe(false);
  expect(app.shows("id:layout-1")).toBe(true);
  expect(app.shows("id:layout-2")).toBe(true);
  await app.press("id:layout-6");
  await app.waitFor("id:layout-6_2", { timeout: 3000 });
  await app.press("id:layout-6_2");
  await app.waitFor("id:layout-whole", { timeout: 3000 });
  expect(app.texts()).toContain("Layout 6 › 6_2");
  // under the map, what its marks say: the usual ones in sight, the rest for who asks
  expect(app.shows("id:map-key")).toBe(true);
  expect(app.shows("id:map-legend")).toBe(true);
  expect(app.texts()).toContain("Way in");
  expect(app.texts()).toContain("Way out");
  // turned to face as the game's map does: a quarter turn at a press, mirrored at another, kept for the area
  expect(app.shows("id:layout-turn")).toBe(false);
  await app.press("id:layout-rotate");
  await app.waitFor("90°", { timeout: 3000 });
  await app.press("id:layout-rotate");
  await app.press("id:layout-flip");
  await app.waitFor("180° · mirrored", { timeout: 3000 });
  // seen big, the same layout, turned the same
  await app.press("id:layout-big");
  await app.waitUntil(() => app.texts().filter((s) => s === "Layout 6 › 6_2").length === 2, { timeout: 3000 });
  expect(app.texts().filter((s) => s === "180° · mirrored").length).toBe(2);
  // two more quarter turns and the mirror off, in the big view: as Exile UI drew it
  await app.press("id:layout-flip >> nth=0");
  await app.press("id:layout-rotate >> nth=0");
  await app.press("id:layout-rotate >> nth=0");
  await app.waitUntil(() => !app.shows("id:layout-turn"), { timeout: 3000 });
});

// Path of Exile 1's Labyrinth: a run of the official client's log, from the plaza into its fourth room, and the day's
// compass of its difficulty as poelab writes it.
const labLog = (tencent: boolean) => JSON.stringify([{ root: "src/leveling/testdata", log: "src/leveling/testdata/poe1-lab.txt", tencent }]);
const POE1 = JSON.stringify({ poe1_dir: null, poe2_dir: null, game: "Poe1", language: null });
const LINK = "https://www.poelab.com/wp-content/labfiles/merciless.json";
const labRoom = (id: number, name: string, x: number, y: number, exits: Record<string, number>, contents: string[] = []) => ({
  name,
  areacode: "",
  id: String(id),
  x: String(x),
  y: String(y),
  contents,
  exits: Object.fromEntries(Object.entries(exits).map(([d, to]) => [d, String(to)])),
});
const COMPASS = JSON.stringify({
  difficulty: "Merciless",
  date: new Date().toISOString().slice(0, 10),
  rooms: [
    labRoom(1, "estate walkways", 40, 128, { N: 2, NE: 3 }, ["silver-key"]),
    labRoom(2, "sanitorium passage", 140, 60, { NE: 4 }, ["darkshrine"]),
    labRoom(3, "sanitorium passage", 140, 196, { NE: 4 }, ["golden-key"]),
    labRoom(4, "aspirant's trial", 244, 128, { NW: 5 }),
    labRoom(5, "basilica passage", 311, 128, { NE: 6 }),
    labRoom(6, "aspirant's trial", 414, 128, {}),
  ],
});

// in Simplified Chinese, on Tencent's realm: the same log read as Tencent's client's (the rooms' ids are every realm's);
// `message`: what poelab's page posts
const startLab = (locale = "en", message?: unknown) =>
  open("./leveling.fixture.tsx", {
    locale,
    storage: { ...(locale === "en" ? {} : TENCENT_REALM), ...(message ? { "test.poelabMessage": JSON.stringify(message) } : {}) },
    width: 1280,
    height: 1400,
    platform: "windows",
    network: {},
    modules: { "pobt/native": { "Pob.levelingFind": () => labLog(locale !== "en"), "Pob.settings": POE1, ...pictures() } },
  });

test("in the Labyrinth: the compass poelab's page gives loaded, the room the player is in on it", async () => {
  const app = await startLab("en", { kind: "compass", url: LINK, text: COMPASS });
  await app.waitFor("In Basilica Passage", { timeout: 15000 });
  // the Labyrinth in place of the guide, the compass of the run's difficulty wanted, poelab a press away
  expect(app.shows("id:leveling-lab")).toBe(true);
  expect(app.shows("id:leveling-guide")).toBe(false);
  expect(app.texts()).toContain("No Merciless layout loaded for today: open poelab's lab layout here, or open the compass file you downloaded.");
  expect(app.shows("text:Open poelab's lab layout")).toBe(true);
  await app.press("id:poelab-posts");
  await app.waitUntil(() => app.shows("label:Labyrinth map"), { timeout: 5000 });
  expect(app.texts().some((s) => s.startsWith("Merciless · "))).toBe(true);
  expect(app.texts()).toContain("In Basilica Passage");
  // the room the player is in drawn large, where to go said, the whole layout under it
  expect(app.shows("label:The room you are in")).toBe(true);
  expect(app.texts()).toContain("Next: the north-east door, to Izaro");
  expect(app.texts()).toContain("The whole layout");
  expect(app.texts()).toContain("Not the room you are in? Press the room you are in.");
  // loaded, it offers another
  expect(app.shows("text:Load another layout from poelab")).toBe(true);
  // poelab credited, its site a press away
  await app.press("text:poelab.com");
  expect(app.openedUrls()).toContain("https://www.poelab.com/");
});

test("poelab's page giving no compass: why, said on the card", async () => {
  const app = await startLab("zh-CN", { kind: "error", url: LINK, message: "TypeError: Failed to fetch" });
  await app.waitFor("在教堂过道", { timeout: 15000 });
  await app.press("id:poelab-posts");
  await app.waitFor("poelab 页面没有给出 compass 文件：请点它的 compass 链接，或下载后打开文件。", { timeout: 5000 });
  expect(app.shows("label:帝王试炼地图")).toBe(false);
});

test("a compass file downloaded: opened, or its JSON pasted", async () => {
  const app = await startLab("zh-CN");
  await app.waitFor("在教堂过道", { timeout: 15000 });
  app.onPick(() => [{ name: "merciless.json", data: new TextEncoder().encode(COMPASS) }]);
  await app.press("id:lab-file");
  await app.waitUntil(() => app.shows("label:帝王试炼地图"), { timeout: 5000 });
  expect(app.texts().some((s) => s.startsWith("无情 · "))).toBe(true);
  expect(app.picks()[0].filters.map((f) => f.extensions)).toEqual([["json"]]);
  // what is no compass, pasted, is told
  await app.press("id:lab-paste");
  await app.type("id:lab-input", "<!DOCTYPE html>");
  await app.press("id:lab-load");
  await app.waitFor("这不是 compass：请打开 poelab 的 compass 文件，或粘贴它的全部文字。", { timeout: 5000 });
});

test("a compass file dropped on the card is loaded", async () => {
  const app = await startLab();
  await app.waitFor("In Basilica Passage", { timeout: 15000 });
  // a file of poelab's with no day in it: the day it is loaded
  // the test's own folder (its URL is asset:/… or file:///…), as a file manager drags a file from it
  const file = `file:///${new URL("./testdata/lab-compass.json", import.meta.url).href.replace(/^[a-z]+:\/*/, "")}`;
  await app.dropFiles("id:leveling-lab", [file]);
  await app.waitUntil(() => app.shows("label:Labyrinth map"), { timeout: 5000 });
  expect(app.texts().some((s) => s.startsWith("Merciless · "))).toBe(true);
});

// Running the Merciless lab, the Uber lab's compass loaded: said first to be another difficulty's, with the run's a
// press away; its map folded, and faded when shown, the room not followed on it.
test("a compass of another difficulty than the run's: said so, the run's to load, its map folded", async () => {
  const app = await startLab();
  await app.waitFor("In Basilica Passage", { timeout: 15000 });
  const file = `file:///${new URL("./testdata/lab-compass-uber.json", import.meta.url).href.replace(/^[a-z]+:\/*/, "")}`;
  await app.dropFiles("id:leveling-lab", [file]);
  await app.waitFor("id:lab-other", { timeout: 5000 });
  expect(app.texts().some((s) => s.startsWith("Uber · "))).toBe(true);
  expect(app.texts()).toContain("This is the Uber layout and you are running Merciless: your room is not followed until the Merciless layout is loaded.");
  expect(app.texts()).toContain("Load the Merciless layout");
  expect(app.shows("label:Labyrinth map")).toBe(false);
  expect(app.shows("label:The room you are in")).toBe(false);
  await app.press("text:Show the Uber layout loaded");
  await app.waitUntil(() => app.shows("label:Labyrinth map"), { timeout: 5000 });
});

// What an earlier POBT kept of a compass: its reading (rooms without their doors), not its text. It is dropped, not
// shown as it was; a compass kept by its text is read again.
test("a compass kept in an older shape is dropped; one kept by its text is read again", async () => {
  const today = new Date().toISOString().slice(0, 10);
  const rooms = JSON.parse(COMPASS).rooms.map((r: { id: string; name: string; x: string; y: string; contents: string[] }, i: number) => ({ id: r.id, name: r.name, x: Number(r.x), y: Number(r.y), exits: i < 5 ? [i + 1] : [], secret: [], contents: r.contents, trial: r.name === "aspirant's trial" }));
  const old = { compasses: { Merciless: { compass: { difficulty: "Merciless", date: today, rooms }, day: today } }, last: "Merciless", marks: null };
  const open1 = await open("./leveling.fixture.tsx", {
    locale: "en",
    storage: { "leveling.lab": JSON.stringify(old) },
    width: 1280,
    height: 1400,
    platform: "windows",
    network: {},
    modules: { "pobt/native": { "Pob.levelingFind": () => labLog(false), "Pob.settings": POE1, ...pictures() } },
  });
  await open1.waitFor("In Basilica Passage", { timeout: 15000 });
  expect(open1.texts()).toContain("No Merciless layout loaded for today: open poelab's lab layout here, or open the compass file you downloaded.");
  const kept = { compasses: { Merciless: { text: COMPASS, day: today } }, last: "Merciless", marks: null };
  const open2 = await open("./leveling.fixture.tsx", {
    locale: "en",
    storage: { "leveling.lab": JSON.stringify(kept) },
    width: 1280,
    height: 1400,
    platform: "windows",
    network: {},
    modules: { "pobt/native": { "Pob.levelingFind": () => labLog(false), "Pob.settings": POE1, ...pictures() } },
  });
  await open2.waitFor("Next: the north-east door, to Izaro", { timeout: 15000 });
});

// The act's map, and an area's page chosen from it: its steps, what is there, the ways on; back to where the player is.
test("an area pressed on the act's map shows its page, its links the next one's", async () => {
  const app = await start(TENCENT);
  await app.waitFor("id:act-map", { timeout: 15000 });
  // where the player is, Act 2, each area once and apart from the others
  expect(app.shows("id:act-area-G2_1")).toBe(true);
  const a = app.layout("id:act-area-G2_1")!;
  const b = app.layout("id:act-area-G2_town")!;
  expect(a.x !== b.x || a.y !== b.y).toBe(true);
  // another act: its map; an area of it pressed, its page
  await app.press("text:1 >> nth=0");
  await app.waitFor("id:act-area-G1_13_1", { timeout: 5000 });
  await app.press("id:act-area-G1_13_1");
  await app.waitFor("Guide · Ogham Farmlands", { timeout: 5000 });
  expect(app.texts()).toContain("The Lost Lute");
  expect(app.texts()).toContain("Optional");
  expect(app.texts()).toContain("Two Weapon Set Passive Skill Points");
  // a way on from it
  await app.press("label:Ogham Village");
  await app.waitFor("Guide · Ogham Village", { timeout: 5000 });
  expect(app.texts()).toContain("Salvage Bench Unlock");
  await app.press("text:Where I am");
  await app.waitFor("Guide · Vastiri Outskirts", { timeout: 5000 });
  expect(app.shows("id:act-area-G2_1")).toBe(true);
  // the rows of the act's areas go to one too
  await app.press("id:route-open");
  await app.waitFor("id:route-G2_town", { timeout: 3000 });
  await app.press("id:route-G2_town");
  await app.waitFor("Guide · The Ardura Caravan", { timeout: 5000 });
  expect(app.texts()).toContain("The act's quests");
  expect(app.texts()).toContain("Tradition's Toll");
});

test("the act's map in any width: the way turns at the edge, no area on another, what may be skipped under its own", async () => {
  for (const width of [560, 1280, 2200]) {
    const app = await start(TENCENT, "en", TENCENT_REALM, width);
    await app.waitFor("id:act-map", { timeout: 15000 });
    const card = app.layout("id:leveling-act")!;
    const way = ["G2_1", "G2_town", "G2_10_1", "G2_10_2", "G2_2", "G2_3", "G2_4_1", "G2_4_2", "G2_4_3", "G2_5_1", "G2_5_2", "G2_6", "G2_7", "G2_8", "G2_9_1", "G2_9_2", "G2_12"];
    const aside = ["G2_13", "Abyss_Intro", "Abyss_Hub"];
    const boxes = [...way, ...aside].map((id) => app.layout(`id:act-area-${id}`)!);
    for (const [i, b] of boxes.entries()) {
      expect(b.x).toBeGreaterThanOrEqual(card.x);
      expect(b.x + b.width).toBeLessThanOrEqual(card.x + card.width);
      for (const c of boxes.slice(i + 1)) expect(b.x + b.width <= c.x || c.x + c.width <= b.x || b.y + b.height <= c.y || c.y + c.height <= b.y).toBe(true);
    }
    const [town, trial] = [app.layout("id:act-area-G2_town")!, app.layout("id:act-area-G2_13")!];
    expect(trial.y).toBeGreaterThanOrEqual(town.y + town.height);
    expect(Math.abs(trial.x - town.x)).toBeLessThanOrEqual(20);
  }
});

/** A picture of one pixel. */
const DOT = "data:image/png;base64,iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAYAAAAfFcSJAAAADUlEQVR42mNk+M9QDwADhgGAWjR9awAAAABJRU5ErkJggg==";

test("the act's map says where to go next, and shows the game's painting where the client has it", async () => {
  const app = await start(TENCENT, "en", TENCENT_REALM, 1280, JSON.stringify({ "painting/CaravanLandscape": DOT, "painting/Caravan": DOT, "map/Boss": DOT, "land/2": DOT, "plate/2": DOT }));
  await app.waitFor("id:act-next", { timeout: 15000 });
  await app.waitFor("id:act-painting", { timeout: 5000 });
  expect(app.shows("id:act-land")).toBe(true);
  await app.press("id:act-next");
  await app.waitFor("Guide · The Ardura Caravan", { timeout: 5000 });
  // resting on an area: its boss, what it gives
  await app.hover("id:act-area-G2_1");
  await app.waitFor("id:act-area-card", { timeout: 5000 });
  const plain = await start(TENCENT);
  await plain.waitFor("id:act-map", { timeout: 15000 });
  expect(plain.shows("id:act-painting")).toBe(false);
});

test("a client being updated: its pictures show once it can be read, asked for again a few times", async () => {
  let asks = 0;
  let busy = true;
  const app = await open("./leveling.fixture.tsx", {
    locale: "en",
    storage: TENCENT_REALM,
    width: 1280,
    height: 1400,
    platform: "windows",
    network: EXILE_UI,
    clock: {},
    modules: {
      "pobt/native": {
        "Pob.levelingFind": () => TENCENT,
        "Pob.settings": POE2,
        ...pictures(),
        "Pob.levelingArt": (wanted: string) => {
          asks++;
          return busy ? "{}" : JSON.stringify(Object.fromEntries((JSON.parse(wanted) as string[]).map((n) => [n, n === "land/2" ? DOT : ""])));
        },
      },
    },
  });
  await app.waitFor("id:act-map", { timeout: 15000 });
  await app.wait(1000);
  const first = asks;
  expect(first).toBeGreaterThan(0);
  expect(app.shows("id:act-land")).toBe(false);
  busy = false;
  await app.wait(61_000);
  await app.waitFor("id:act-land", { timeout: 5000 });
  // answered, with a picture or none: not asked for again
  const answered = asks;
  await app.wait(130_000);
  expect(asks).toBe(answered);
});

test("the head says what to do here and how its boss fights; the rest waits to be asked for", async () => {
  const app = await start(TENCENT);
  await app.waitFor("id:act-map", { timeout: 15000 });
  expect(app.shows("id:leveling-todo")).toBe(true);
  for (const s of ["Rathbreaker", "Boss damage", "Physical", "Weak to", "Fire"]) expect(app.texts()).toContain(s);
  for (const s of ["Resists", "+10% to Lightning Resistance"])  expect(app.texts()).not.toContain(s);
  // with no client's pictures the page is whole, POBT's icons in their place
  expect(app.shows("id:act-land")).toBe(false);
  expect(app.shows("id:act-plate")).toBe(true);
  await app.press("id:route-open");
  await app.waitFor("+10% to Lightning Resistance", { timeout: 3000 });
  await app.press("id:route-G2_9_2");
  await app.waitFor("Guide · The Spires of Deshar", { timeout: 5000 });
});

test("a log without the character's start: nothing is said to be missed", async () => {
  const official = JSON.stringify([{ root: "src/leveling/testdata", log: "src/leveling/testdata/poe2-act5.txt", tencent: false }]);
  const app = await start(official, "en", { "market.realm": JSON.stringify({ poe1: "pc", poe2: "poe2" }) });
  await app.waitFor("id:act-map", { timeout: 15000 });
  expect(app.texts()).not.toContain("Reward missed");
  expect(app.shows("id:leveling-missed-gifts")).toBe(false);
  await app.press("id:route-open");
  await app.waitFor("The log does not have this character from the start, so what was missed is not known.", { timeout: 3000 });
});

test("the kinds of reward left out show nowhere", async () => {
  const app = await start(TENCENT);
  await app.waitFor("id:act-map", { timeout: 15000 });
  await app.press("id:act-area-G2_town");
  await app.waitUntil(() => app.texts().includes("Two Weapon Set Passive Skill Points"), { timeout: 5000 });
  await app.press("id:route-open");
  await app.press("id:leveling-rewards");
  await app.press("label:Passive points");
  await app.waitUntil(() => !app.texts().includes("Two Weapon Set Passive Skill Points"), { timeout: 5000 });
  expect(app.texts()).toContain("Tradition's Toll");
});

test("a note on an area is kept, shown in the overlay, and shared with its preset", async () => {
  const app = await start(TENCENT);
  await app.waitFor("id:guide-more", { timeout: 15000 });
  await app.press("id:guide-more");
  await app.waitFor("id:leveling-note", { timeout: 3000 });
  await app.type("id:leveling-note", "North first");
  await app.press("label:Overlay");
  await app.waitUntil(() => app.windowIds().includes("leveling-overlay"), { timeout: 5000 });
  await app.press("text:Route presets");
  await app.waitFor("Notes on areas: 1", { timeout: 5000 });
  await app.press("text:Copy to share");
  const text = await app.clipboard();
  const shared = JSON.parse(String(text));
  expect(shared.notes).toEqual({ G2_1: "North first" });
  // what is no preset, pasted, is told
  await app.type("label:Paste a preset shared with you", "hello");
  await app.press("text:Add it");
  await app.waitFor("This is not a POBT route preset.", { timeout: 5000 });
});

test("the overlay only over the game: hidden while another program is in front", async () => {
  let front = "game";
  const app = await open("./leveling.fixture.tsx", {
    locale: "en",
    storage: { ...TENCENT_REALM, "leveling.settings": JSON.stringify({ overlay: true, overlayFollow: true }) },
    width: 1280,
    height: 1400,
    platform: "windows",
    network: EXILE_UI,
    modules: { "pobt/native": { "Pob.levelingFind": () => TENCENT, "Pob.settings": POE2, ...pictures(), "Pob.priceFront": () => front } },
  });
  await app.waitUntil(() => app.windowIds().includes("leveling-overlay"), { timeout: 15000 });
  const visible = () => app.window("leveling-overlay").state()?.visible;
  expect(visible()).toBe(true);
  front = "";
  await app.waitUntil(() => visible() === false, { timeout: 5000 });
  front = "game";
  await app.waitUntil(() => visible() === true, { timeout: 5000 });
});

// Path of Exile's guide the same: The Coast's later visit headed by the area gone into before it.
test("Path of Exile's areas: what to do there later, its links", async () => {
  const logs = JSON.stringify([{ root: "src/leveling/testdata", log: "src/leveling/testdata/poe1-coast.txt", tencent: false }]);
  const app = await open("./leveling.fixture.tsx", {
    locale: "en",
    width: 1280,
    height: 1400,
    platform: "windows",
    network: EXILE_UI,
    modules: { "pobt/native": { "Pob.levelingFind": () => logs, "Pob.settings": JSON.stringify({ poe1_dir: null, poe2_dir: null, game: "Poe1", language: null }), ...pictures() } },
  });
  await app.waitFor("id:guide-more", { timeout: 15000 });
  await app.press("id:guide-more");
  await app.waitFor("id:leveling-later", { timeout: 3000 });
  expect(app.texts()).toContain("After going into");
  await app.press("text:9 >> nth=0");
  await app.press("id:act-area-2_9_8");
  await app.waitFor("Guide · The Quarry", { timeout: 5000 });
  expect(app.texts()).toContain("Physical Damage");
  expect(app.texts()).toContain("On visit 2");
});

// The build guides are read on the website: the tab has the campaign alone, whatever an earlier POBT kept.
test("the tab shows no build guide", async () => {
  const chosen = { build: "poe1-juggernaut-boneshatter", variant: "start", stage: null };
  const app = await start(TENCENT, "en", { ...TENCENT_REALM, "leveling.build": JSON.stringify({ view: "guide", brief: false, done: [], poe1: chosen, poe2: { ...chosen, build: null } }) });
  await app.waitFor("id:leveling-now", { timeout: 15000 });
  for (const id of ["view-guide", "build-guide", "build-now"]) expect(app.shows(`id:${id}`)).toBe(false);
});
