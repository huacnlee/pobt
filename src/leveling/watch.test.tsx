import { expect, open, test } from "nsh/test";
import one from "./testdata/watch-poe1.json";

// The checks of the character being played, on a log written "now" (`Pob.levelingRead` stood in for). The account is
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

type Options = { storage?: Record<string, string>; locale?: string; log?: string[]; accounts?: object[]; front?: () => string; clock?: { time: number }; fixture?: string; platform?: "windows" | "macos" };
const start = (answer: (request: any) => object, o: Options = {}) => {
  const log = o.log ?? lines();
  return open(o.fixture ?? "./leveling.fixture.tsx", {
    locale: o.locale ?? "en",
    storage: { ...REALM, "leveling.watch.told": JSON.stringify(["a1"]), ...o.storage },
    width: 1280,
    height: 1600,
    platform: o.platform ?? "windows",
    network: {},
    clock: o.clock,
    modules: {
      "pobt/native": {
        "Pob.levelingFind": () => JSON.stringify([{ root: "game", log: "game/Client.txt", tencent: false }]),
        "Pob.levelingRead": (_: string, from: string) => JSON.stringify({ next: log.length, lines: log.slice(Number(from)) }),
        "Pob.settings": POE1,
        // no picture of the game's, whatever the machine has
        "Pob.levelingArt": () => "{}",
        "Pob.artLoad": () => undefined,
        "Pob.artUrls": '["",""]',
        "Pob.priceFront": o.front ?? (() => ""),
        "Pob.watchAccounts": JSON.stringify(o.accounts ?? [{ name: "Exile#1", id: "a1" }]),
        "Pob.watchCharacter": (json: string) => JSON.stringify(answer(JSON.parse(json))),
      },
    },
  });
};

test("asked by itself in play: one line and the most urgent thing to do, the rest and the numbers a press away", async () => {
  const asked: any[] = [];
  const app = await start((r) => (asked.push(r), low));
  await app.waitFor("id:watch-to-do", { timeout: 15000 });
  expect(asked).toEqual([{ game: "poe1", tencent: false, name: "Tester", place: { act: 5, areaLevel: 41 }, guide: null }]);
  expect(app.texts("id:watch-to-do")[0]).toMatch(/^\d+ to improve$/);
  expect(app.texts("id:watch-urgent")[0]).toContain("Fire resistance is too low: change a ring or the belt first.");
  expect(app.shows("id:watch-do-resist")).toBe(true);
  // nothing else outside: no numbers, no source, nothing to put away
  for (const id of ["watch-details", "watch-vitals", "watch-age", "watch-dismiss-resist", "watch-behind", "watch-connect", "watch-notice"]) expect([id, app.shows(`id:${id}`)]).toEqual([id, false]);

  await app.press("id:watch-more");
  await app.waitFor("id:watch-vitals", { timeout: 3000 });
  expect(app.shows("id:watch-urgent")).toBe(false);
  expect(app.texts()).toContain("It is -12%; where you are it should be at least 0%.");
  // what the act's end will take from the others
  expect(app.texts()).toContain("Raise Cold, Lightning resistance before this act's last boss.");
  expect(app.layout("id:watch-resist")!.y).toBeLessThan(app.layout("id:watch-resistNext")!.y);
  expect(app.texts("id:watch-age")[0]).toBe("Updated just now");
  // put away for this stage, and shown again
  await app.press("id:watch-dismiss-resist");
  await app.waitUntil(() => !app.shows("id:watch-resist"), { timeout: 3000 });
  await app.press("id:watch-again");
  await app.waitFor("id:watch-resist", { timeout: 3000 });
  // by the button: solved now
  const well = low.resists;
  low.resists = well.map((r) => ({ ...r, value: 60, total: 60 }));
  await app.press("id:watch-refresh");
  await app.waitUntil(() => app.texts().some((s) => s.startsWith("Solved: resistances")), { timeout: 5000 });
  low.resists = well;
  expect(app.shows("id:watch-resist")).toBe(false);
  expect(asked.length).toBe(2);
});

test("what was solved is said for a while, then no more, with nothing pressed", async () => {
  let n = 0;
  const well = { ...low, resists: low.resists.map((r) => ({ ...r, value: 60, total: 60 })) };
  const app = await start(() => (n++ ? well : low), { clock: { time: Date.now() } });
  await app.waitFor("id:watch-to-do", { timeout: 15000 });
  await app.press("id:watch-more");
  await app.press("id:watch-refresh");
  const solved = () => app.texts().some((s) => s.startsWith("Solved: "));
  await app.waitUntil(solved, { timeout: 5000 });
  await app.wait(2 * 60_000);
  expect(solved()).toBe(true);
  await app.wait(70_000);
  expect(solved()).toBe(false);
});

test("turned off, nothing is asked by itself; without an account, what the log says and how to connect", async () => {
  let asked = 0;
  const app = await start(() => (asked++, { error: "needAccount" }), { storage: { "leveling.settings": JSON.stringify({ watch: false }) } });
  await app.waitFor("id:watch-connect", { timeout: 15000 });
  expect(app.shows("id:watch-account")).toBe(true);
  // Act 1 to Act 5 at once: the rewards between
  expect(app.texts("id:watch-urgent")[0]).toContain("Go back for permanent rewards: ");
  await new Promise((r) => setTimeout(r, 2500));
  expect(asked).toBe(0);
  await app.press("id:watch-more");
  await app.press("id:watch-refresh");
  await app.waitFor("No account signed in here has Tester.", { timeout: 3000 });
  expect(asked).toBe(1);
  // a build code in its place
  await app.press("id:watch-paste");
  await app.type("label:Paste a build code", "code");
  await app.press("id:watch-check");
  await app.waitUntil(() => asked === 2, { timeout: 3000 });
  // turned on again where it was read
  await app.press("label:Check my character as I play");
  await app.waitUntil(() => JSON.parse(app.storage()["leveling.settings"]!).watch === true, { timeout: 3000 });
});

/** What is kept of a character read from a build code at level 41, in Act 5; `more` changes it. */
const byCode = (more: object = {}) => ({ "leveling.watch": JSON.stringify({ "pc:Tester": { snapshot: low, at: Date.now() - 600_000, of: { level: 41, act: 5 }, pasted: true, asked: { at: Date.now() - 600_000, level: 41, act: 5, notBefore: 0 }, paces: [], memory: { said: {}, dismissed: {}, snoozed: {} }, ...more } }) });

test("a build code's advice is withdrawn at the next level or act, with nothing pressed", async () => {
  const same = await start(() => low, { storage: byCode() });
  await same.waitFor("id:watch-urgent", { timeout: 15000 });
  expect(same.texts("id:watch-urgent")[0]).toContain("Fire resistance is too low");
  expect(same.shows("id:watch-behind")).toBe(false);

  for (const [change, log] of [[{}, lines(42)], [{ of: { level: 41, act: 4 } }, lines()]] as const) {
    const app = await start(() => low, { storage: byCode(change), log });
    await app.waitFor("id:watch-behind", { timeout: 15000 });
    expect(app.texts("id:watch-behind")[0]).toContain("Out of date: this is your character at level 41.");
    expect(app.texts().some((s) => s.startsWith("Fire resistance is too low"))).toBe(false);
    await app.press("id:watch-more");
    expect(app.shows("id:watch-vitals")).toBe(false);
    expect(app.shows("id:watch-paste")).toBe(true);
  }
});

test("an account that does not answer: its advice stands until the next level, then only that it is out of date", async () => {
  const account = { pasted: false };
  const fails = () => ({ error: "login" });
  const app = await start(fails, { storage: byCode(account), log: lines(42) });
  await app.waitFor("text:Out of date: this is your character at level 41. Read it again under Details.", { timeout: 15000 });
  expect(app.texts().some((s) => s.startsWith("Fire resistance is too low"))).toBe(false);
  await app.press("id:watch-more");
  expect(app.shows("id:watch-error")).toBe(true);
  const same = await start(fails, { storage: byCode(account) });
  await same.waitFor("id:watch-urgent", { timeout: 15000 });
  await new Promise((r) => setTimeout(r, 1500));
  expect(same.texts("id:watch-urgent")[0]).toContain("Fire resistance is too low");
});

const UNTOLD = { "leveling.watch.told": "[]" };

test("before an account is first asked by itself, the page says which, and it can be turned off there", async () => {
  let asked = 0;
  const answer = () => (asked++, low);
  const app = await start(answer, { storage: UNTOLD });
  await app.waitFor("id:watch-notice", { timeout: 15000 });
  expect(app.texts().some((s) => s.includes("Tester of the account Exile#1 (PC)"))).toBe(true);
  await new Promise((r) => setTimeout(r, 2500));
  expect(asked).toBe(0);
  await app.press("id:watch-notice-off");
  await app.waitUntil(() => !app.shows("id:watch-notice"), { timeout: 3000 });
  await new Promise((r) => setTimeout(r, 1500));
  expect(asked).toBe(0);
  expect(JSON.parse(app.storage()["leveling.settings"]!).watch).toBe(false);

  const other = await start(answer, { storage: UNTOLD, accounts: [{ name: "Exile#1", id: "a1" }, { name: "", id: "a2" }] });
  await other.waitFor("id:watch-notice", { timeout: 15000 });
  expect(other.texts().some((s) => s.includes("Exile#1, an account with no name yet"))).toBe(true);
  await other.press("id:watch-notice-start");
  await other.waitFor("id:watch-to-do", { timeout: 5000 });
  expect(other.shows("id:watch-notice")).toBe(false);
  expect(asked).toBe(1);
  expect(JSON.parse(other.storage()["leveling.watch.told"]!)).toEqual(["a1", "a2"]);
});

test("with no overlay, the notice left in view for 15 seconds gives way by itself and the character is read", async () => {
  let asked = 0;
  const app = await start(() => (asked++, low), { storage: UNTOLD, clock: { time: Date.now() }, front: () => "game" });
  await app.waitFor("id:watch-notice", { timeout: 15000 });
  expect(app.shows("id:overlay-notice")).toBe(false);
  await app.wait(13_000);
  expect(asked).toBe(0);
  await app.waitUntil(() => asked === 1, { timeout: 5000 });
  expect(app.shows("id:watch-notice")).toBe(false);
});

const OVERLAY = { ...UNTOLD, "leveling.settings": JSON.stringify({ overlay: true }) };
/** The app with its overlay open and its own window behind the game, where the page's notice does not count. */
const inGame = async (o: Options, answer: () => object) => {
  const app = await start(answer, { storage: OVERLAY, clock: { time: Date.now() }, front: () => "game", ...o });
  await app.setLifecycle("inactive");
  await app.waitFor("id:overlay-notice", { timeout: 15000 });
  return app;
};

test("the overlay says what will be read: the realm and the character, never the account; 15 seconds of it are enough, once", async () => {
  let asked = 0;
  const app = await inGame({}, () => (asked++, low));
  const words = app.texts("id:overlay-notice")[0]!;
  expect(words).toContain("POBT will read Tester (PC) as you play");
  expect(words).toContain("The full account is on the Leveling page in POBT.");
  expect(words).not.toContain("Exile");
  expect(app.texts("id:watch-notice")[0]).toContain("Exile#1");
  await app.wait(12_000);
  expect(asked).toBe(0);
  await app.waitUntil(() => asked === 1, { timeout: 6000 });
  expect(app.shows("id:overlay-notice")).toBe(false);
  expect(JSON.parse(app.storage()["leveling.watch.told"]!)).toEqual(["a1"]);
  // told once: not at the next start
  const again = await start(() => (asked++, low), { storage: { ...OVERLAY, "leveling.watch.told": JSON.stringify(["a1"]) }, front: () => "game" });
  await again.waitUntil(() => asked === 2, { timeout: 15000 });
  expect(again.shows("id:overlay-notice")).toBe(false);
});

test("the overlay closed before its 15 seconds: nothing is read", async () => {
  let asked = 0;
  const app = await inGame({}, () => (asked++, low));
  await app.wait(10_000);
  await app.press("label:Close the overlay");
  await app.waitUntil(() => !app.windowIds().includes("leveling-overlay"), { timeout: 5000 });
  await app.wait(20_000);
  expect(asked).toBe(0);
  expect(app.storage()["leveling.watch.told"]).toBe("[]");
});

test("another program in front before the overlay's 15 seconds: nothing is read, and they start over", async () => {
  let asked = 0;
  let front = "game";
  for (const overlayFollow of [false, true]) {
    asked = 0;
    front = "game";
    const app = await inGame({ front: () => front, storage: { ...UNTOLD, "leveling.settings": JSON.stringify({ overlay: true, overlayFollow }) } }, () => (asked++, low));
    await app.wait(10_000);
    front = "";
    await app.wait(20_000);
    expect(asked).toBe(0);
    front = "game";
    await app.wait(11_000);
    expect(asked).toBe(0);
    await app.waitUntil(() => asked === 1, { timeout: 8000 });
  }
});

test("turned off in the overlay: nothing is read, and the setting is off", async () => {
  let asked = 0;
  const app = await inGame({}, () => (asked++, low));
  await app.press("id:overlay-notice-off");
  await app.waitUntil(() => !app.shows("id:overlay-notice"), { timeout: 3000 });
  await app.wait(20_000);
  expect(asked).toBe(0);
  expect(JSON.parse(app.storage()["leveling.settings"]!).watch).toBe(false);
});

test("off Windows, where the window in front is not known, the overlay's notice does not count", async () => {
  let asked = 0;
  const app = await inGame({ platform: "macos" }, () => (asked++, low));
  expect(app.texts("id:overlay-notice")[0]).toContain("Starts once you have seen it there.");
  await app.wait(20_000);
  expect(asked).toBe(0);
});

test("a character the site has not caught up on is marked in a short line, in Chinese too", async () => {
  const app = await start(() => low, { locale: "zh-CN", log: lines(43) });
  await app.waitFor("id:watch-behind", { timeout: 15000 });
  expect(app.texts("id:watch-behind")[0]).toBe("网站上还是你 41 级时的角色，暂时按它给建议。");
  expect(app.shows("text:我的角色")).toBe(true);
  expect(app.texts("id:watch-urgent")[0]).toContain("火焰抗性太低：先换戒指或腰带。");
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
  await boss.waitFor("id:watch-to-do", { timeout: 15000 });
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
    return { ...one, hits: [], guide: { stage: "act3", mains: [main] } };
  };
  const chosen = { build: "poe1-deadeye-one-arrow-three-links", variant: "start", stage: null };
  const app = await start(guided, { fixture: "./build-guide.fixture.tsx", storage: { "leveling.build": JSON.stringify({ view: "campaign", brief: false, done: [], poe1: chosen, poe2: { ...chosen, build: null } }) } });
  await app.waitFor("id:watch-to-do", { timeout: 15000 });
  await app.press("id:watch-more");
  await app.waitFor("id:watch-damageGuide", { timeout: 3000 });
  expect(app.texts().some((s) => s.startsWith("Lightning Arrow for clearing, with the guide's gems and passives of this stage on your own items, deals 900; you deal 100: 9.0 times less.") && s.endsWith("Not counted, as you lack the attributes, mana or spirit for them: Trinity."))).toBe(true);
  expect(app.shows("id:watch-links")).toBe(true);
  // what is calculated: the stage's main skill with the links worn with it, and the way with its mastery
  expect(asked[0].guide).toMatchObject({ stage: "act3", mains: [{ use: "clear", gem: "Lightning Arrow" }, { use: "boss", gem: "Artillery Ballista" }] });
  expect(asked[0].guide.mains[0].links[0]).toEqual(["Lightning Arrow", "Mirage Archer", "Multiple Projectiles", "Trinity", "Elemental Damage with Attacks", "Added Cold Damage"]);
  expect(asked[0].guide.way).toContainEqual([44316, 47642]);
  await app.press("id:watch-do-damageGuide");
  await app.waitFor("id:build-guide", { timeout: 3000 });
});
