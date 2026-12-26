import { expect, open, test } from "nsh/test";

// The build guide of the Leveling tab: chosen, read with no log, kept, beside the campaign, and its trade links.
const settings = (game: "Poe1" | "Poe2") => JSON.stringify({ poe1_dir: null, poe2_dir: null, game, language: null });
const COAST = JSON.stringify([{ root: "src/leveling/testdata", log: "src/leveling/testdata/poe1-coast.txt", tencent: false }]);
const REALM = { "market.realm": JSON.stringify({ poe1: "pc", poe2: "poe2" }) };
const LEAGUES = { body: { result: [{ id: "Umbra", text: "Umbra", realm: "pc" }, { id: "Standard", text: "Standard", realm: "pc" }] } };

const start = (opts: { game?: "Poe1" | "Poe2"; logs?: string; locale?: string; storage?: Record<string, string>; chosen?: object } = {}) =>
  open("./leveling.fixture.tsx", {
    locale: opts.locale ?? "en",
    storage: { ...REALM, ...opts.storage, ...(opts.chosen ? { "leveling.build": JSON.stringify({ view: "guide", brief: false, done: [], ...opts.chosen }) } : {}) },
    width: 1280,
    height: 4000,
    platform: "windows",
    network: {
      "https://www.pathofexile.com/api/trade/data/leagues": LEAGUES,
      "https://poe.game.qq.com/*": { body: { result: [] } },
      "https://raw.githubusercontent.com/*": { status: 404, body: "" },
    },
    modules: {
      "pobt/native": {
        "Pob.levelingFind": () => opts.logs ?? "[]",
        "Pob.settings": settings(opts.game ?? "Poe1"),
        "Pob.artLoad": async () => false,
        "Pob.artUrls": "[]",
        "Pob.passivePictures": async () => "[]",
      },
    },
  });
const RANGER = { poe1: { build: "poe1-deadeye-one-arrow-three-links", variant: "start", stage: null }, poe2: { build: null, variant: "start", stage: null } };
const MERCENARY = { poe1: { build: null, variant: "start", stage: null }, poe2: { build: "poe2-mercenary-permafrost", variant: "start", stage: null } };

test("with no log: a build is chosen, its stages read, a step ticked", async () => {
  const app = await start();
  await app.waitFor("id:view-guide", { timeout: 15000 });
  await app.press("id:view-guide");
  await app.press("Marauder");
  await app.waitFor("id:build-poe1-juggernaut-boneshatter", { timeout: 5000 });
  await app.press("id:build-poe1-juggernaut-boneshatter");
  await app.waitFor("id:build-guide", { timeout: 5000 });
  const texts = app.texts();
  expect(texts).toContain("Boneshatter Juggernaut");
  expect(texts).toContain("Level 1 to 12");
  expect(texts).toContain("Ground Slam");
  // whose guide it is made from, with a way to it
  expect(texts).toContain("Made from the guides of Zizaran");
  expect(app.shows("id:build-credits")).toBe(true);
  // where a gem comes from, by the class's own quests
  expect(texts.some((s) => s.includes(": reward of "))).toBe(true);
  // its author gives one variant, so there is none to choose
  expect(app.shows("id:variant-rich")).toBe(false);
  // a step done stays ticked, until all are unticked
  await app.press("label:The Tidal Island: kill Hailrake for Chance to Bleed, then buy Volley.");
  await app.waitFor("Untick all steps", { timeout: 3000 });
  // the page's head: what the build asks for, and what is done next with its button
  expect(app.shows("id:build-next")).toBe(true);
  const before = JSON.parse(app.storage()["leveling.build"]!).done.length;
  await app.press("id:next-done");
  await app.waitUntil(() => JSON.parse(app.storage()["leveling.build"]!).done.length === before + 1, { timeout: 3000 });
  await app.press("label:Untick all steps");
  await app.waitUntil(() => !app.texts().includes("Untick all steps"), { timeout: 3000 });
  // what to refund, what characters die of, and a unique to buy
  await app.press("id:stage-t1");
  await app.waitFor("id:buy-Kaom's Sign", { timeout: 3000 });
  expect(app.texts()).toContain("Kills you");
  expect(app.texts()).toContain("Refund");
  await app.press("id:stage-end");
  await app.waitFor("id:buy-Ryslatha's Coil", { timeout: 3000 });
  // the whole setup on one screen opens over the stage, and is copied as a Path of Building code of every stage
  expect(app.shows("id:build-setup")).toBe(false);
  await app.press("id:show-setup");
  await app.waitFor("id:build-setup", { timeout: 3000 });
  await app.press("id:copy-code");
  await app.waitFor("Copied", { timeout: 3000 });
  // kept for the next run
  expect(JSON.parse(app.storage()["leveling.build"]!)).toMatchObject({ view: "guide", brief: true, done: [], poe1: { build: "poe1-juggernaut-boneshatter", variant: "start", stage: "end" } });
});

test("a stage's checks and the character its author shared", async () => {
  const app = await start({ chosen: { ...RANGER, poe1: { ...RANGER.poe1, stage: "act3" } } });
  await app.waitFor("id:build-sample", { timeout: 15000 });
  // a guide whose last stage is not shown says nothing of what comes after it
  expect(app.shows("id:build-after")).toBe(false);
});

test("a guide that ends with the campaign leads to its author's next; one with no passives says so", async () => {
  const poe2 = (build: string, stage: string) => start({ game: "Poe2", chosen: { poe1: RANGER.poe2, poe2: { build, variant: "start", stage } } });
  const shadow = await poe2("poe2-shadow-concussive-trap", "act5");
  await shadow.waitFor("id:build-after", { timeout: 15000 });
  await shadow.press("Trap Endgame Guide");
  await shadow.waitUntil(() => shadow.openedUrls().length > 0, { timeout: 5000 });
  expect(shadow.openedUrls()[0]!.startsWith("https://")).toBe(true);
  const deadeye = await poe2("poe2-deadeye-ice-shot", "act1");
  await deadeye.waitFor("The passive tree is in the author's own guide.", { timeout: 15000 });
  await deadeye.waitFor("id:build-no-passives", { timeout: 5000 });
});

test("beside the campaign: the player's stage, the steps of their area, and the guide opens there", async () => {
  const app = await start({ logs: COAST, chosen: { ...RANGER, poe1: { ...RANGER.poe1, build: "poe1-juggernaut-boneshatter" }, view: "campaign" } });
  await app.waitFor("id:build-now", { timeout: 15000 });
  await app.waitFor("Boneshatter Juggernaut · Act 1", { timeout: 5000 });
  // The Tidal Island's page has the guide's step there
  await app.press("id:act-area-1_1_2a");
  await app.waitFor("label:The Tidal Island: kill Hailrake for Chance to Bleed, then buy Volley.", { timeout: 5000 });
  await app.press("id:build-open");
  await app.waitFor("id:build-guide", { timeout: 5000 });
  expect(app.texts()).toContain("You are here");
});

test("in Simplified Chinese on Tencent's realm: Tencent's names", async () => {
  const app = await start({ game: "Poe2", locale: "zh-CN", storage: { "market.realm": JSON.stringify({ poe1: "tencent", poe2: "tencent-poe2" }) }, chosen: MERCENARY });
  await app.waitFor("佣兵冰喷", { timeout: 15000 });
  await app.waitFor("永冻弩箭", { timeout: 5000 });
  const texts = app.texts();
  expect(texts).toContain("碎裂弹药");
  expect(texts).toContain("佣兵 · 古灵使徒斗士");
  expect(texts.some((s) => s.includes("国服"))).toBe(false);
});

test("a gem is searched on the trade site of the realm and league in the title bar", async () => {
  const app = await start({ chosen: RANGER });
  await app.waitFor("id:build-guide", { timeout: 15000 });
  await app.press("id:buy-Galvanic Arrow");
  await app.waitUntil(() => app.openedUrls().length > 0, { timeout: 5000 });
  const url = new URL(app.openedUrls()[0]!);
  expect(url.origin + url.pathname).toBe("https://www.pathofexile.com/trade/search/Umbra");
  expect(JSON.parse(url.searchParams.get("q")!).query.type).toBe("Galvanic Arrow");
});
