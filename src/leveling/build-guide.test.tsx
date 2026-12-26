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

test("with no log: a build is chosen, its variant and stages read, a step ticked", async () => {
  const app = await start();
  await app.waitFor("id:view-guide", { timeout: 15000 });
  await app.press("id:view-guide");
  await app.waitFor("id:build-poe1-deadeye-one-arrow-three-links", { timeout: 5000 });
  await app.press("id:build-poe1-deadeye-one-arrow-three-links");
  await app.waitFor("id:build-guide", { timeout: 5000 });
  const texts = app.texts();
  expect(texts).toContain("Three-Trigger Deadeye");
  expect(texts).toContain("Level 1 to 12");
  expect(texts).toContain("Galvanic Arrow");
  // whose guide it is made from, with a way to it
  expect(texts).toContain("Made from the guides of ksc小波");
  expect(app.shows("id:build-credits")).toBe(true);
  // where a gem comes from, by the class's own quests
  expect(texts.some((s) => s.includes("Manaforged Arrows: reward of The Caged Brute, Act 1"))).toBe(true);
  // a league's start names bases, not the uniques bought with currency
  expect(texts).toContain("Short Bow");
  expect(app.shows("id:buy-Silverbranch")).toBe(false);
  // a step done stays ticked, until all are unticked
  await app.press("label:The Tidal Island: kill Hailrake for Mirage Archer.");
  await app.waitFor("Untick all steps", { timeout: 3000 });
  // the page's head: what the build asks for, and what is done next with its button
  expect(app.shows("id:build-next")).toBe(true);
  const before = JSON.parse(app.storage()["leveling.build"]!).done.length;
  await app.press("id:next-done");
  await app.waitUntil(() => JSON.parse(app.storage()["leveling.build"]!).done.length === before + 1, { timeout: 3000 });
  await app.press("label:Untick all steps");
  await app.waitUntil(() => !app.texts().includes("Untick all steps"), { timeout: 3000 });
  await app.press("id:variant-rich");
  await app.waitFor("id:buy-Silverbranch", { timeout: 3000 });
  // what a stage asks for, an example of its character, what to refund, and what characters die of
  await app.press("id:stage-t1");
  await app.waitFor("Free mana, in shots 5", { timeout: 3000 });
  expect(app.texts()).toContain("Accuracy above life");
  expect(app.texts()).toContain("Kills you");
  await app.press("id:stage-crit");
  await app.waitFor("id:buy-Hyrri's Truth", { timeout: 3000 });
  expect(app.shows("id:build-sample")).toBe(true);
  expect(app.texts()).toContain("Refund");
  await app.press("id:stage-mid");
  await app.waitFor("id:buy-The Fledgling", { timeout: 3000 });
  // the whole setup on one screen opens over the stage, and is copied as a Path of Building code of every stage
  expect(app.shows("id:build-setup")).toBe(false);
  await app.press("id:show-setup");
  await app.waitFor("id:build-setup", { timeout: 3000 });
  await app.press("id:copy-code");
  await app.waitFor("Copied", { timeout: 3000 });
  expect(app.shows("id:build-steps")).toBe(true);
  // kept for the next run
  expect(JSON.parse(app.storage()["leveling.build"]!)).toMatchObject({ view: "guide", brief: true, done: [], poe1: { build: "poe1-deadeye-one-arrow-three-links", variant: "rich", stage: "mid" } });
});

test("beside the campaign: the player's stage, the steps of their area, and the guide opens there", async () => {
  const app = await start({ logs: COAST, chosen: { ...RANGER, view: "campaign" } });
  await app.waitFor("id:build-now", { timeout: 15000 });
  await app.waitFor("Three-Trigger Deadeye · Act 1", { timeout: 5000 });
  // The Tidal Island's page has the guide's step there
  await app.press("id:route-open");
  await app.press("id:route-1_1_2a");
  await app.waitFor("label:The Tidal Island: kill Hailrake for Mirage Archer.", { timeout: 5000 });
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
  expect(texts).toContain("武器组 1");
  expect(texts).toContain("佣兵 · 战术家");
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
