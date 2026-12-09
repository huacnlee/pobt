import { expect, open, test } from "nsh/test";

const POE1 = JSON.stringify({ poe1_dir: null, poe2_dir: null, game: "Poe1", language: null });
const LEAGUES = JSON.stringify({ result: [{ id: "Standard", text: "Standard", realm: "pc" }, { id: "Keepers", text: "Keepers", realm: "pc" }] });
// the trade site's stats as Path of Building keeps them
const STATS = JSON.stringify([
  { id: "explicit.stat_3299347043", text: "+# to maximum Life", type: "explicit" },
  { id: "explicit.stat_3372524247", text: "+#% to Fire Resistance", type: "explicit" },
]);

type Search = { realm: string; league: string; search: { query: Record<string, any> } };

/** The page, its searches of the trade site answered by `listings` and kept in `asked`. */
function start(answer: (s: Search) => object = () => ({ total: 3, listings: [], url: "https://www.pathofexile.com/trade/search/Keepers/x" })) {
  const asked: Search[] = [];
  const bulk: object[] = [];
  return open("./pricecheck.fixture.tsx", {
    locale: "en",
    width: 1100,
    height: 900,
    network: {
      "*": (r) => (r.url.includes("/data/leagues") ? { status: 200, body: LEAGUES } : { status: 404, body: "" }),
    },
    modules: {
      "pobt/native": {
        "Pob.settings": POE1,
        "Pob.tradeSiteStats": () => STATS,
        "Pob.tradeSearch": (json: string) => {
          const s = JSON.parse(json) as Search;
          asked.push(s);
          return JSON.stringify(answer(s));
        },
        "Pob.tradeStatics": () => JSON.stringify([{ id: "divine", text: "Divine Orb" }, { id: "chaos", text: "Chaos Orb" }]),
        "Pob.tradeBulk": (json: string) => {
          bulk.push(JSON.parse(json));
          return JSON.stringify({ total: 2, url: "https://www.pathofexile.com/trade/exchange/Keepers/y", offers: [
            { have: "chaos", pay: 170, get: 1, stock: 4, seller: "a" },
            { have: "chaos", pay: 350, get: 2, stock: 9, seller: "b" },
          ] });
        },
      },
    },
  }).then((app) => Object.assign(app, { asked, bulk }));
}

const listing = (amount: number, currency: string, seller: string) => ({ amount, currency, seller, indexed: "" });

test("a unique copied is searched on the realm's trade site and shows its cheapest listings", async () => {
  const app = await start(() => ({ total: 3, url: "u", listings: [listing(5, "divine", "a"), listing(5, "divine", "b"), listing(6, "divine", "c")] }));
  await app.waitFor("Nothing checked yet", { timeout: 15000 });
  await app.type("label:Copied", "Item Class: Belts|Rarity: Unique|Headhunter|Leather Belt|--------|Item Level: 84|--------|Corrupted");
  await app.press("text:Run check");
  // each price apart from how many ask it, its currency by its name
  await app.waitFor("text:2 selling", { timeout: 20000 });
  const texts = app.texts();
  expect(texts).toContain("Unique");
  expect(texts).toContain("Leather Belt");
  for (const text of ["5", "Divine Orb", "2 selling", "6", "1 selling"]) expect(texts).toContain(text);
  expect(texts).toContain("3 found");
  expect(app.asked[0]).toMatchObject({ realm: "pc", league: "Keepers", search: { query: { name: "Headhunter", type: "Leather Belt" } } });
  expect(app.asked[0].search.query.filters.misc_filters.filters.corrupted).toEqual({ option: "true" });
});

test("a rare's mods are its search's filters: one unticked, searched again without it", async () => {
  const app = await start();
  await app.waitFor("Nothing checked yet", { timeout: 15000 });
  await app.type("label:Copied", "Item Class: Rings|Rarity: Rare|Doom Loop|Ruby Ring|--------|Item Level: 81|--------|+78 to maximum Life|+40% to Fire Resistance");
  await app.press("text:Run check");
  await app.waitUntil(() => app.asked.length === 1, { timeout: 20000 });
  expect(app.asked[0].search.query.type).toBe("Ruby Ring");
  expect(app.asked[0].search.query.stats[0].filters.map((f: { id: string }) => f.id)).toEqual(["explicit.stat_3299347043", "explicit.stat_3372524247"]);
  await app.waitFor("label:+40% to Fire Resistance", { timeout: 10000 });
  await app.press("label:+40% to Fire Resistance");
  await app.press("text:Search again");
  await app.waitUntil(() => app.asked.length === 2, { timeout: 20000 });
  expect(app.asked[1].search.query.stats[0].filters.map((f: { id: string }) => f.id)).toEqual(["explicit.stat_3299347043"]);
});

test("an item's links are searched as at least 1 to 6, picked", async () => {
  const app = await start();
  await app.waitFor("Nothing checked yet", { timeout: 15000 });
  await app.type("label:Copied", "Item Class: Body Armours|Rarity: Unique|Tabula Rasa|Simple Robe|--------|Sockets: W-W-W-W-W-W|--------|Item Level: 70");
  await app.press("text:Run check");
  await app.waitUntil(() => app.asked.length === 1, { timeout: 20000 });
  // six links: ticked, at least six
  expect(app.asked[0].search.query.filters.socket_filters.filters.links).toEqual({ min: 6 });
  expect(app.accessibility("label:Links 6")?.checked).toBe("true");
  await app.press("label:Links 5");
  await app.press("text:Search again");
  await app.waitUntil(() => app.asked.length === 2, { timeout: 20000 });
  expect(app.asked[1].search.query.filters.socket_filters.filters.links).toEqual({ min: 5 });
});

test("a currency is priced by the bulk exchange", async () => {
  const app = await start();
  await app.waitFor("Nothing checked yet", { timeout: 15000 });
  await app.type("label:Copied", "Item Class: Stackable Currency|Rarity: Currency|Divine Orb|--------|Stack Size: 3/20");
  await app.press("text:Run check");
  await app.waitFor("text:4 in stock", { timeout: 20000 });
  expect(app.texts()).toContain("170");
  expect(app.texts()).toContain("Chaos Orb");
  expect(app.bulk[0]).toMatchObject({ realm: "pc", league: "Keepers", want: "divine", have: ["chaos"] });
  expect(app.asked).toHaveLength(0);
});

test("the site's failure is said, not waited on", async () => {
  const app = await start(() => ({ error: "rate-limited:42" }));
  await app.waitFor("Nothing checked yet", { timeout: 15000 });
  await app.type("label:Copied", "Item Class: Belts|Rarity: Unique|Headhunter|Leather Belt");
  await app.press("text:Run check");
  await app.waitFor("text:No price: The trade site asks to wait 42 s before searching again", { timeout: 20000 });
});

test("the hotkey and the clipboard are off until turned on, and kept", async () => {
  const app = await start();
  await app.waitFor("Nothing checked yet", { timeout: 15000 });
  await app.press("label:Price every item copied");
  await app.waitUntil(() => JSON.parse(app.storage()["pricecheck.settings"] ?? "{}").watch === true, { timeout: 5000 });
  expect(JSON.parse(app.storage()["pricecheck.settings"]).hotkey).toBe(false);
});
