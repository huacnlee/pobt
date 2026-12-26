import { expect, open, test } from "nsh/test";
import one from "./testdata/watch-poe1.json";

// The check-up of the character being played, on a log written "now" (`Pob.levelingRead` stood in for). The account is
// always stood in for too (`Pob.watchCharacter`): no test asks a site.

const POE1 = JSON.stringify({ poe1_dir: null, poe2_dir: null, game: "Poe1", language: null });
const REALM = { "market.realm": JSON.stringify({ poe1: "pc", poe2: "poe2" }) };
const two = (n: number) => String(n).padStart(2, "0");
const stamp = (ago: number) => {
  const d = new Date(Date.now() - ago * 1000);
  return `${d.getFullYear()}/${two(d.getMonth() + 1)}/${two(d.getDate())} ${two(d.getHours())}:${two(d.getMinutes())}:${two(d.getSeconds())}`;
};
const area = (ago: number, level: number, id: string) => `${stamp(ago)} 1 a [DEBUG Client 1] Generating level ${level} area "${id}" with seed ${ago}`;
const level = (ago: number, n: number) => `${stamp(ago)} 1 a [INFO Client 1] : Tester (Witch) is now level ${n}`;
/** Act 5, its first area entered 30 s ago, at level 41. */
const lines = (n = 41) => [area(900, 1, "1_1_1"), level(890, 2), area(600, 41, "1_5_1"), level(500, n), area(30, 41, "1_5_2")];

const low = { ...one, resists: one.resists.map((r) => ({ ...r, value: r.type === "Fire" ? -12 : 20, total: r.type === "Fire" ? -12 : 20 })), hits: [] };

const start = (answer: (request: any) => object, o: { storage?: Record<string, string>; locale?: string; log?: string[]; accounts?: object[] } = {}) => {
  const log = o.log ?? lines();
  return open("./leveling.fixture.tsx", {
    locale: o.locale ?? "en",
    storage: { ...REALM, "leveling.watch.told": JSON.stringify(["a1"]), ...o.storage },
    width: 1280,
    height: 1600,
    platform: "windows",
    network: {},
    modules: {
      "pobt/native": {
        "Pob.levelingFind": () => JSON.stringify([{ root: "game", log: "game/Client.txt", tencent: false }]),
        "Pob.levelingRead": (_: string, from: string) => JSON.stringify({ next: log.length, lines: log.slice(Number(from)) }),
        "Pob.settings": POE1,
        "Pob.watchAccounts": JSON.stringify(o.accounts ?? [{ name: "Exile#1", id: "a1" }]),
        "Pob.watchCharacter": (json: string) => JSON.stringify(answer(JSON.parse(json))),
      },
    },
  });
};

test("asked by itself in play: how the character stands, what is wrong, the worst first", async () => {
  const asked: any[] = [];
  const app = await start((r) => (asked.push(r), low));
  await app.waitFor("id:watch-vitals", { timeout: 15000 });
  expect(asked).toEqual([{ game: "poe1", tencent: false, name: "Tester", place: { act: 5, areaLevel: 41 }, guide: null }]);
  expect(app.shows("id:watch-resist")).toBe(true);
  expect(app.texts()).toContain("Fire resistance too low: -12%");
  // what the act's end will take from the others
  expect(app.texts()).toContain("Cold, Lightning resistance falls to -10% after this act");
  expect(app.layout("id:watch-resist")!.y).toBeLessThan(app.layout("id:watch-resistNext")!.y);
  expect(app.texts().some((s) => s.startsWith("Updated just now"))).toBe(true);
  // three shown, the rest a press away
  expect(app.shows("id:watch-points")).toBe(false);
  await app.press("id:watch-more");
  await app.waitFor("id:watch-points", { timeout: 3000 });
  // put away for this stage, and shown again
  await app.press("id:watch-dismiss-resist");
  await app.waitUntil(() => !app.shows("id:watch-resist"), { timeout: 3000 });
  await app.press("id:watch-again");
  await app.waitFor("id:watch-resist", { timeout: 3000 });
  // by the button: solved now
  low.resists = low.resists.map((r) => ({ ...r, value: 60, total: 60 }));
  await app.press("id:watch-refresh");
  await app.waitUntil(() => app.texts().some((s) => s.startsWith("Solved: resistances")), { timeout: 5000 });
  expect(app.shows("id:watch-resist")).toBe(false);
  expect(asked.length).toBe(2);
});

test("turned off, nothing is asked by itself; without an account, what the log says and how to connect", async () => {
  let asked = 0;
  const app = await start(() => (asked++, { error: "needAccount" }), { storage: { "leveling.settings": JSON.stringify({ watch: false }) } });
  await app.waitFor("id:watch-connect", { timeout: 15000 });
  expect(app.shows("id:watch-account")).toBe(true);
  // Act 1 to Act 5 at once: the rewards between
  expect(app.shows("id:watch-quest")).toBe(true);
  await new Promise((r) => setTimeout(r, 2500));
  expect(asked).toBe(0);
  await app.press("id:watch-refresh");
  await app.waitFor("No account signed in here has Tester.", { timeout: 3000 });
  expect(asked).toBe(1);
  // a build code in its place
  await app.press("id:watch-paste");
  await app.type("label:Paste a build code", "code");
  await app.press("id:watch-check");
  await app.waitUntil(() => asked === 2, { timeout: 3000 });
});

test("before an account is first asked by itself, the page says which, and it can be turned off there", async () => {
  let asked = 0;
  const answer = () => (asked++, low);
  const told = { "leveling.watch.told": "[]" };
  const app = await start(answer, { storage: told });
  await app.waitFor("id:watch-notice", { timeout: 15000 });
  expect(app.texts().some((s) => s.includes("Tester of the account Exile#1 (PC)"))).toBe(true);
  await new Promise((r) => setTimeout(r, 2500));
  expect(asked).toBe(0);
  await app.press("id:watch-notice-off");
  await app.waitUntil(() => !app.shows("id:watch-notice"), { timeout: 3000 });
  await new Promise((r) => setTimeout(r, 1500));
  expect(asked).toBe(0);
  expect(JSON.parse(app.storage()["leveling.settings"]!).watch).toBe(false);

  const other = await start(answer, { storage: told, accounts: [{ name: "Exile#1", id: "a1" }, { name: "", id: "a2" }] });
  await other.waitFor("id:watch-notice", { timeout: 15000 });
  expect(other.texts().some((s) => s.includes("Exile#1, an account with no name yet"))).toBe(true);
  await other.press("id:watch-notice-start");
  await other.waitFor("id:watch-vitals", { timeout: 5000 });
  expect(other.shows("id:watch-notice")).toBe(false);
  expect(asked).toBe(1);
  expect(JSON.parse(other.storage()["leveling.watch.told"]!)).toEqual(["a1", "a2"]);
});

test("left in view, the notice gives way by itself and the character is read", async () => {
  let asked = 0;
  const app = await start(() => (asked++, low), { storage: { "leveling.watch.told": "[]" } });
  await app.waitFor("id:watch-notice", { timeout: 15000 });
  await app.waitFor("id:watch-vitals", { timeout: 25000 });
  expect(asked).toBe(1);
}, 60000);

test("a character the site has not caught up on is marked, in Chinese too", async () => {
  const app = await start(() => low, { locale: "zh-CN", log: lines(43) });
  await app.waitFor("id:watch-stale", { timeout: 15000 });
  expect(app.texts()).toContain("这是 41 级时的角色，游戏里已经 43 级。网站还没更新，数字可能偏旧。");
  expect(app.shows("text:角色体检")).toBe(true);
});

test("the overlay says the worst once, and nothing in an area with a boss", async () => {
  const storage = { "leveling.settings": JSON.stringify({ overlay: true }) };
  const hurt = { ...low, resists: low.resists.map((r) => ({ ...r, value: -5, total: -5 })) };
  const app = await start(() => hurt, { storage });
  await app.waitUntil(() => app.windowIds().includes("leveling-overlay"), { timeout: 15000 });
  // what it said is kept: not again at this stage
  const said = (a: typeof app) => JSON.parse(a.storage()["leveling.watch"] ?? "{}")["pc:Tester"]?.memory.said;
  await app.waitUntil(() => said(app)?.resist === "act5", { timeout: 10000 });
  // Kitava's
  const boss = await start(() => hurt, { storage, log: [...lines(), area(12, 45, "1_5_8")] });
  await boss.waitFor("id:watch-vitals", { timeout: 15000 });
  await new Promise((r) => setTimeout(r, 1500));
  expect(said(boss)).toEqual({});
});

test("the maps out of reach, on the page and in the overlay: asked for once, not again and again", async () => {
  const app = await start(() => low, { storage: { "leveling.settings": JSON.stringify({ overlay: true }) } });
  await app.waitUntil(() => app.texts().some((s) => s.startsWith("The maps could not be got")), { timeout: 15000 });
  await new Promise((r) => setTimeout(r, 1500));
  expect(app.requests().filter((r) => r.url.includes("Exile-UI")).length).toBeLessThan(5);
});

test("with a guide chosen: its stage is calculated too, what differs is said against it, and it opens there", async () => {
  const asked: any[] = [];
  const guided = (r: any) => {
    asked.push(r);
    const deals = (value: number) => ({ stat: "CombinedDPS", value, left: ["Trinity"] });
    const main = { use: "clear", gem: "Lightning Arrow", mine: { stat: "CombinedDPS", value: 100, done: false }, skills: deals(400), tree: deals(900) };
    return { ...one, hits: [], guide: { stage: "act4", mains: [main] } };
  };
  const chosen = { build: "poe1-deadeye-ice-shot", variant: "start", stage: null };
  const app = await start(guided, { storage: { "leveling.build": JSON.stringify({ view: "campaign", brief: false, done: [], poe1: chosen, poe2: { ...chosen, build: null } }) } });
  await app.waitFor("id:watch-vitals", { timeout: 15000 });
  if (app.shows("id:watch-more")) await app.press("id:watch-more");
  await app.waitFor("id:watch-damageGuide", { timeout: 3000 });
  expect(app.texts().some((s) => s.startsWith("Compared with the guide you chose, Lightning Arrow for clearing, with this stage's gems and passives on your own items: it deals 900, you deal 100 (9.0 times).") && s.endsWith("Not counted, as you lack the attributes, mana or spirit for them: Trinity."))).toBe(true);
  expect(app.shows("id:watch-links")).toBe(true);
  await app.press("id:watch-do-damageGuide");
  await app.waitFor("id:build-guide", { timeout: 3000 });
});
