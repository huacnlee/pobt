import { expect, open, type StubRequest, test } from "nsh/test";
import { LEAGUE, stubNinja } from "./testdata/ninja";

/** The market's window (market.fixture.tsx) for `game`, its trade history what `history` answers. */
function start(history: unknown = { error: "needs-login" }, settings: Record<string, unknown> = {}, locale = "en-US") {
  const calls: { realm: string; league: string }[] = [];
  const saved: { name: string; text: string }[] = [];
  const stub = stubNinja();
  const app = open("./market.fixture.tsx", {
    locale,
    width: 1200,
    height: 900,
    modules: {
      "pobt/native": {
        "Pob.settings": JSON.stringify({ game: "Poe1", ...settings }),
        "Pob.tradeHistory": (json: string) => (calls.push(JSON.parse(json)), JSON.stringify(history)),
        "Pob.saveDownload": (name: string, text: string) => (saved.push({ name, text }), "C:/Downloads"),
        "Pob.openDir": () => {},
      },
    },
    network: {
      ...stub.network,
      "https://www.pathofexile.com/*": (r: StubRequest) => (r.url.includes("/data/leagues") ? { body: { result: [{ id: LEAGUE, realm: "pc", text: LEAGUE }, { id: "Standard", realm: "pc", text: "Standard" }] } } : { status: 404, body: "" }),
    },
  });
  return app.then((a) => Object.assign(a, { calls, saved }));
}

const at = (days: number, hour: number) => {
  const d = new Date();
  d.setDate(d.getDate() - days);
  d.setHours(hour, 5, 0, 0);
  return d.toISOString();
};
const sale = (id: string, time: string, name: string, amount: number, currency: string, count = 1) => ({ id, time, name, amount, currency, count, icon: "", rarity: "" });

test("the stash's tabs show what one of each item is worth, and warn of one without a price", async () => {
  const app = await start();
  await app.press("nav-stash");
  await app.waitFor("stash-tab-currency", { timeout: 15000 });
  await app.waitFor("Divine Orb · 1 div");
  await app.waitFor("Orb of Fusing · 0.5 c");
  await app.waitFor("Chaos Orb · 1 c");
  await app.waitFor("Mirror of Kalandra · no price in this market");
  // no stash is read: said, and nothing counted
  await app.waitFor("No stash is read yet: each slot shows what one of its item is worth.");
  expect(app.shows("stash-tab-worth")).toBe(false);
  // another page of the tab, then another tab
  await app.press("stash-page-league");
  await app.waitUntil(() => !app.shows("Divine Orb · 1 div"));
  await app.press("stash-essence");
  await app.waitFor("stash-tab-essence");
  await app.waitFor("Deafening Essence of Rage · no price in this market");
  // a priced one opens its page
  await app.press("stash-currency");
  await app.press("Divine Orb · 1 div");
  await app.waitUntil(() => !app.shows("stash-tabs"));
});

test("the sales are listed by day in one currency, with no spending made up, and saved as a CSV", async () => {
  const app = await start({ sales: [sale("a", at(0, 1), "Large Cluster Jewel", 2, "divine"), sale("b", at(3, 1), "Chaos Orb", 50, "chaos", 5), sale("c", at(3, 2), "Ring", 1, "mirror"), sale("d", at(60, 2), "Belt", 9, "chaos")] });
  await app.press("nav-sales");
  await app.waitFor("Today", { timeout: 15000 });
  await app.waitFor("3 days ago");
  expect(app.calls).toEqual([{ realm: "pc", league: LEAGUE }]);
  // two divines and 50 chaos, in divines as the player counts
  await app.waitFor("2.33");
  expect(app.shows("60 days ago")).toBe(false);
  // a mirror has no price here: said, not guessed
  await app.waitFor("1 sold for a currency without a price here, not counted");
  expect(app.texts().some((s) => /spent/i.test(s))).toBe(false);
  await app.press(`3 days ago 2 sold`);
  await app.waitFor("5 × Chaos Orb");
  await app.press("sales-export");
  await app.waitUntil(() => app.saved.length === 1);
  expect(app.saved[0]!.text.trim().split("\r\n").length).toBe(4);
  await app.type("sales-search", "cluster");
  await app.waitUntil(() => !app.shows("3 days ago"));
  expect(app.shows("Today")).toBe(true);
});

test("a connection that breaks is said in words, without an address, and asked again on a press", async () => {
  const app = await start({ error: "network: disconnected" });
  await app.press("nav-sales");
  await app.waitFor("The connection broke before the site answered, several times over. Check your network or proxy, then try again.", { timeout: 15000 });
  await app.press("sales-retry");
  await app.waitUntil(() => app.calls.length === 2);
});

test("the sales kept show when the site asks to sign in, with the way to do so", async () => {
  const first = await start({ sales: [sale("a", at(0, 1), "Large Cluster Jewel", 2, "divine")] });
  await first.press("nav-sales");
  await first.waitFor("Today", { timeout: 15000 });
  await first.waitUntil(() => Object.keys(first.storage()).some((k) => k.startsWith("market.file:sales/pc/")));
  const kept = first.storage();
  const app = await open("./market.fixture.tsx", {
    locale: "en-US",
    width: 1200,
    height: 900,
    storage: kept,
    modules: { "pobt/native": { "Pob.settings": JSON.stringify({ game: "Poe1" }), "Pob.tradeHistory": JSON.stringify({ error: "needs-login" }) } },
    network: { ...stubNinja().network, "https://www.pathofexile.com/*": { body: { result: [{ id: LEAGUE, realm: "pc", text: LEAGUE }] } } },
  });
  await app.press("nav-sales");
  await app.waitFor("sales-trouble", { timeout: 15000 });
  await app.waitFor("sales-sign-in");
  await app.waitFor("Today");
});

test("Path of Exile 2's sales on Tencent's realm are asked of its own site, in its own words", async () => {
  const calls: unknown[] = [];
  const app = await open("./market.fixture.tsx", {
    locale: "zh-CN",
    width: 1200,
    height: 900,
    storage: { "market.realm": JSON.stringify({ poe2: "tencent-poe2" }) },
    modules: {
      "pobt/native": {
        "Pob.settings": JSON.stringify({ game: "Poe2" }),
        "Pob.tradeHistory": (json: string) => (calls.push(JSON.parse(json)), JSON.stringify({ sales: [{ ...sale("a", at(1, 3), "光之预兆", 4, "exalted"), icon: "https://poecdn.game.qq.com/gen/image/WzI1/46a2/Omen.png" }] })),
      },
    },
    network: {
      ...stubNinja().network,
      "https://poecurrency.top/*": { status: 500, body: "" },
      "https://poe.game.qq.com/*": { body: { result: [{ id: "S1赛季", realm: "poe2", text: "S1赛季" }] } },
    },
  });
  await app.waitFor("nav-sales", { timeout: 15000 });
  await app.press("nav-sales");
  // the market's own failure takes nothing from the sales kept in its base unit
  await app.waitFor("昨天", { timeout: 15000 });
  await app.press("昨天 1 笔交易");
  await app.waitFor("光之预兆");
  // its pictures are on Tencent's copy of the CDN
  expect(Object.values(app.storage()).some((v) => String(v).includes("gen/image/WzI1/46a2/Omen.png"))).toBe(true);
  expect(calls).toEqual([{ realm: "tencent-poe2", league: "S1赛季" }]);
  expect(app.shows("sales-trouble")).toBe(false);
});
