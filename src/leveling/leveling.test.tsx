import { expect, open, test } from "nsh/test";

// Tencent's Path of Exile 2 client's log: a new character through Act 1 into Act 2.
const TENCENT = JSON.stringify([{ root: "src/leveling/testdata", log: "src/leveling/testdata/Client.txt", tencent: true }]);

// The game chosen in the title bar: Path of Exile 2, whatever the settings of the machine say.
const POE2 = JSON.stringify({ poe1_dir: null, poe2_dir: null, game: "Poe2", language: null });

// The realm chosen in the title bar: Tencent's, the log of whose client is shown.
const TENCENT_REALM = { "market.realm": JSON.stringify({ poe1: "tencent", poe2: "tencent-poe2" }) };

const start = (logs: string, locale = "en") =>
  open("./leveling.fixture.tsx", {
    locale,
    storage: TENCENT_REALM,
    width: 1280,
    height: 1400,
    platform: "windows",
    network: {},
    modules: { "pobt/native": { "Pob.levelingFind": () => logs, "Pob.settings": POE2 } },
  });

test("follows a log: the area, its guide and map, the act's route", async () => {
  const app = await start(TENCENT);
  await app.waitFor("Vastiri Outskirts", { timeout: 15000 });
  const texts = app.texts();
  expect(texts).toContain("Act 2");
  expect(texts).toContain("Area level 16");
  // the route of the act it is in
  expect(texts).toContain("The Halani Gates");
  // poenavi's guide to the area, translated
  expect(texts).toContain("• Kill the boss “Rathbreaker”");
  expect(texts).toContain("First visit");
  // its layouts' map, Exile UI's, drawn
  expect(app.shows("label:Map")).toBe(true);
  // the guide and the map on the left, the route on the right, under the bar of where the player is
  const now = app.layout("id:leveling-now")!;
  const guide = app.layout("id:leveling-guide")!;
  const map = app.layout("id:leveling-map")!;
  const route = app.layout("id:leveling-route")!;
  expect(guide.y).toBeGreaterThanOrEqual(now.y + now.height);
  expect(route.y).toBe(guide.y);
  expect(route.x).toBeGreaterThanOrEqual(guide.x + guide.width);
  expect(map.y).toBeGreaterThanOrEqual(guide.y + guide.height);
});

test("the overlay opens over the game, and closes", async () => {
  const app = await start(TENCENT);
  await app.waitFor("Vastiri Outskirts", { timeout: 15000 });
  expect(app.windowIds()).not.toContain("leveling-overlay");
  await app.press("label:Overlay");
  await app.waitUntil(() => app.windowIds().includes("leveling-overlay"), { timeout: 5000 });
  await app.press("label:Close the overlay");
  await app.waitUntil(() => !app.windowIds().includes("leveling-overlay"), { timeout: 5000 });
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
  expect(texts).toContain("第 2 章");
  expect(texts).toContain("哈拉尼之门");
  expect(texts).toContain("阿杜拉的商队");
  expect(texts).toContain("• 击败首领「摧寨魔」");
});

// Path of Exile's The Coast has seven starts, the sixth with two layouts: the player picks theirs, the map shown follows,
// on the page and over the game alike.
test("the layout picked of an area is the map shown", async () => {
  const logs = JSON.stringify([{ root: "src/leveling/testdata", log: "src/leveling/testdata/poe1-coast.txt", tencent: false }]);
  const settings = JSON.stringify({ poe1_dir: null, poe2_dir: null, game: "Poe1", language: null });
  const app = await open("./leveling.fixture.tsx", {
    locale: "en",
    width: 1280,
    height: 1400,
    platform: "windows",
    network: {},
    modules: { "pobt/native": { "Pob.levelingFind": () => logs, "Pob.settings": settings } },
  });
  await app.waitFor("The Coast", { timeout: 15000 });
  expect(app.accessibility("id:layout-1")?.selected).toBe(true);
  await app.press("id:layout-6");
  await app.waitUntil(() => app.accessibility("id:layout-6")?.selected === true, { timeout: 3000 });
  expect(app.accessibility("id:layout-1")?.selected).toBe(false);
  // the start picked has its own layouts: the first shown, the second picked
  await app.waitUntil(() => app.accessibility("id:layout-6-1")?.selected === true, { timeout: 3000 });
  await app.press("id:layout-6-2");
  await app.waitUntil(() => app.accessibility("id:layout-6-2")?.selected === true, { timeout: 3000 });
});

// Path of Exile 1's Labyrinth: a run of the official client's log, from the plaza into its fourth room, and the day's
// compass of its difficulty as poelab writes it, which the player loads by its link.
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

// in Simplified Chinese, on Tencent's realm: the same log read as Tencent's client's (the rooms' ids are every realm's)
const startLab = (network: Record<string, { status?: number; body: unknown }>, locale = "en") =>
  open("./leveling.fixture.tsx", {
    locale,
    storage: locale === "en" ? {} : TENCENT_REALM,
    width: 1280,
    height: 1400,
    platform: "windows",
    network,
    modules: { "pobt/native": { "Pob.levelingFind": () => labLog(locale !== "en"), "Pob.settings": POE1 } },
  });

test("in the Labyrinth: poelab's compass loaded by its link, the room the player is in on it", async () => {
  const app = await startLab({ [LINK]: { body: COMPASS } });
  await app.waitFor("In Basilica Passage", { timeout: 15000 });
  // the Labyrinth in place of the guide, the compass of the run's difficulty wanted
  expect(app.shows("id:leveling-lab")).toBe(true);
  expect(app.shows("id:leveling-guide")).toBe(false);
  expect(app.texts()).toContain("No Merciless layout loaded for today: copy its compass file from poelab.com and load it here.");
  await app.type("id:lab-input", LINK);
  await app.press("id:lab-load");
  await app.waitUntil(() => app.shows("label:Labyrinth map"), { timeout: 5000 });
  expect(app.texts().some((s) => s.startsWith("Merciless · "))).toBe(true);
  expect(app.texts()).toContain("In Basilica Passage");
  expect(app.texts()).toContain("Not the room you are in? Press the room you are in.");
  // poelab credited, its site a press away
  await app.press("text:poelab.com");
  expect(app.openedUrls()).toContain("https://www.poelab.com/");
});

test("poelab's site not handing the file over: the link opened in the browser, its JSON pasted", async () => {
  const app = await startLab({ [LINK]: { status: 403, body: "<!DOCTYPE html><html><title>Just a moment...</title></html>" } }, "zh-CN");
  await app.waitFor("在教堂过道", { timeout: 15000 });
  await app.type("id:lab-input", LINK);
  await app.press("id:lab-load");
  await app.waitFor("poelab 网站要求用浏览器打开：请在浏览器中打开链接，复制全部文字后粘贴到这里。", { timeout: 5000 });
  await app.press("text:在浏览器中打开链接");
  expect(app.openedUrls()).toContain(LINK);
  await app.type("id:lab-input", COMPASS);
  await app.press("id:lab-load");
  await app.waitUntil(() => app.shows("label:帝王试炼地图"), { timeout: 5000 });
  expect(app.texts().some((s) => s.startsWith("无情 · "))).toBe(true);
});
