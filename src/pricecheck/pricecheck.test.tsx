import { expect, open, test } from "nsh/test";

const POE1 = JSON.stringify({ poe1_dir: null, poe2_dir: null, game: "Poe1", language: null });
const POE2 = JSON.stringify({ poe1_dir: null, poe2_dir: null, game: "Poe2", language: null });
const LEAGUES = JSON.stringify({ result: [
  { id: "Standard", text: "Standard", realm: "pc" },
  { id: "Keepers", text: "Keepers", realm: "pc" },
  { id: "Standard", text: "Standard", realm: "poe2" },
  { id: "Conquerors of Wraeclast", text: "Conquerors of Wraeclast", realm: "poe2" },
] });
// the trade site's stats as Path of Building keeps them
const STATS = JSON.stringify([
  { id: "explicit.stat_3299347043", text: "+# to maximum Life", type: "explicit" },
  { id: "explicit.stat_3372524247", text: "+#% to Fire Resistance", type: "explicit" },
  { id: "fractured.stat_3372524247", text: "+#% to Fire Resistance", type: "fractured" },
  { id: "explicit.stat_2250533757", text: "#% increased Movement Speed", type: "explicit" },
  { id: "pseudo.pseudo_total_life", text: "+# total maximum Life", type: "pseudo" },
  { id: "pseudo.pseudo_total_elemental_resistance", text: "+#% total Elemental Resistance", type: "pseudo" },
]);

/** Whose window is in front, as the native side says it. */
const front = { now: "" };
/** An item with mods waits for Search, as the player may choose. */
const WAITS = { "pricecheck.settings": JSON.stringify({ auto: false }) };

type Search = { realm: string; league: string; search: { query: Record<string, any> } };

/** The page, its searches of the trade site answered by `listings` and kept in `asked`. */
function start(answer: (s: Search) => object = () => ({ total: 3, listings: [], url: "https://www.pathofexile.com/trade/search/Keepers/x" }), storage?: Record<string, string>, settings = POE1, sequence?: () => number, active: () => object = () => ({ error: "login" }), request?: (op: string, args: { text: string }) => object) {
  const asked: Search[] = [];
  const bulk: object[] = [];
  return open("./pricecheck.fixture.tsx", {
    locale: "en",
    platform: sequence ? "windows" : "ios",
    clipboard: sequence ? "Item Class: Belts\nRarity: Unique\nHeadhunter\nLeather Belt\n--------\nItem Level: 84" : null,
    storage,
    width: 1100,
    height: 900,
    network: {
      "*": (r) => (r.url.includes("/data/leagues") ? { status: 200, body: LEAGUES } : { status: 404, body: "" }),
    },
    modules: {
      "pobt/native": {
        "Pob.settings": settings,
        "Pob.accountActive": () => JSON.stringify(active()),
        "Pob.priceClipboardSequence": sequence ?? 0,
        "Pob.pricePointer": "null",
        "Pob.priceGameArea": "null",
        "Pob.priceFront": () => front.now,
        "Pob.priceToGame": true,
        "Pob.tradeSiteStats": () => STATS,
        "Pob.serviceRequest": (op: string, args: string) => JSON.stringify(request ? { ok: request(op, JSON.parse(args)) } : { err: "no build" }),
        "Pob.itemEnglish": (_game: string, _language: string, json: string) => JSON.stringify((JSON.parse(json) as string[]).map((w) => ({ 红玉戒指: "Ruby Ring", "+78 最大生命": "+78 to maximum Life" })[w] ?? null)),
        "Pob.tradeSearch": (json: string) => {
          const s = JSON.parse(json) as Search;
          asked.push(s);
          return JSON.stringify(answer(s));
        },
        "Pob.tradeStatics": () => JSON.stringify([{ id: "divine", text: "Divine Orb" }, { id: "chaos", text: "Chaos Orb" }]),
        "Pob.tradeBulk": (json: string) => {
          bulk.push(JSON.parse(json));
          return JSON.stringify({ total: 2, url: "https://www.pathofexile.com/trade/exchange/Keepers/y", offers: [
            { have: "chaos", pay: 350, get: 2, stock: 9, seller: "b", indexed: ago(2 * 3600) },
            { have: "chaos", pay: 170, get: 1, stock: 4, seller: "a", indexed: ago(30 * 60) },
          ] });
        },
      },
    },
  }).then((app) => Object.assign(app, { asked, bulk }));
}

/** The ISO time `seconds` before now. */
function ago(seconds: number) {
  return new Date(Date.now() - seconds * 1000).toISOString();
}

const listing = (amount: number, currency: string, seller: string, seconds = 200) => ({ amount, currency, seller, indexed: ago(seconds), itemLevel: 84 });

test("a unique copied is searched on the realm's trade site and shows its listings a row each", async () => {
  const app = await start(() => ({
    total: 4,
    url: "u",
    listings: [listing(5, "divine", "a"), listing(5, "divine", "a"), listing(5, "divine", "b", 5 * 3600), listing(6, "divine", "c", 2 * 86400)],
  }));
  await app.waitFor("Nothing checked yet", { timeout: 15000 });
  await app.type("label:Copied", "Item Class: Belts|Rarity: Unique|Headhunter|Leather Belt|--------|Item Level: 84|--------|Corrupted");
  await app.press("text:Run check");
  // each price apart; a seller's two at one price on one row; how long ago each was listed
  await app.waitFor("text:× 2", { timeout: 20000 });
  const texts = app.texts();
  expect(texts).toContain("Headhunter");
  expect(texts).toContain("Leather Belt");
  for (const text of ["Price", "iLvl", "Seller", "Listed", "5", "6", "84", "a", "b", "c", "3 min ago", "5 h ago", "2 d ago"]) expect(texts).toContain(text);
  expect(texts).toContain("Matched");
  expect(texts).toContain("4");
  expect(app.asked[0]).toMatchObject({ realm: "pc", league: "Keepers", search: { query: { name: "Headhunter", type: "Leather Belt" } } });
  expect(app.asked[0].search.query.filters.misc_filters.filters.corrupted).toEqual({ option: "true" });
});

test("an item is tried on the build open of its game: what it does worn, beside its filters", async () => {
  const tried: string[] = [];
  const app = await start(undefined, undefined, POE1, undefined, undefined, (op, a) => {
    if (op !== "pricetry.worn") return {};
    tried.push(a.text);
    return { slot: "Ring 2", label: "Ring 2", dps: 12.34, ehp: -4, unread: 0 };
  });
  const ring = "Item Class: Rings|Rarity: Rare|Doom Loop|Ruby Ring|--------|Item Level: 81|--------|+78 to maximum Life";
  await app.waitFor("Nothing checked yet", { timeout: 15000 });
  // no build open, then the other game's: not tried
  await app.type("label:Copied", ring);
  await app.press("text:Run check");
  await app.waitFor("text:Doom Loop", { timeout: 20000 });
  await app.press("text:Build of poe2");
  await app.press("text:Run check");
  await app.wait(300);
  expect(tried).toHaveLength(0);
  expect(app.texts().join("|")).not.toContain("If equipped");
  await app.press("text:Build of poe1");
  await app.press("text:Run check");
  await app.waitFor("text:DPS +12.3%", { timeout: 20000 });
  expect(app.texts()).toContain("EHP −4.0%");
  expect(app.texts().join("|")).toContain("If equipped (Ring 2)");
  expect(tried).toEqual([ring.split("|").join("\n")]);
  // Tencent's Chinese in Path of Building's words, the mod the dictionary has none for said
  await app.clear("label:Copied");
  await app.type("label:Copied", "物品类别: 戒指|稀 有 度: 稀有|末日之环|红玉戒指|--------|物品等级: 81|--------|+78 最大生命|12 个没人听过的词缀");
  await app.press("text:Run check");
  await app.waitFor("text:1 of its mods not counted", { timeout: 20000 });
  expect(tried[1]).toBe("Rarity: RARE\nItem\nRuby Ring\nItem Level: 81\nImplicits: 0\n+78 to maximum Life");
  // a currency is not worn
  await app.clear("label:Copied");
  await app.type("label:Copied", "Item Class: Stackable Currency|Rarity: Currency|Divine Orb|--------|Stack Size: 3/20");
  await app.press("text:Run check");
  await app.wait(300);
  expect(tried).toHaveLength(2);
});

test("with search as it opens off, a rare opens on its filters, not searched: by its type and what is ticked (its pseudo totals in place of their mods) once Search is pressed", async () => {
  const app = await start(undefined, WAITS);
  await app.waitFor("Nothing checked yet", { timeout: 15000 });
  await app.type("label:Copied", "Item Class: Rings|Rarity: Rare|Doom Loop|Ruby Ring|--------|Item Level: 81|--------|+78 to maximum Life|+40% to Fire Resistance|25% increased Movement Speed");
  await app.press("text:Run check");
  await app.waitFor("label:+40% to Fire Resistance", { timeout: 20000 });
  await app.waitFor("text:Tick the mods to search by, then Search.", { timeout: 5000 });
  for (const text of ["Doom Loop", "Ruby Ring", "Type: Rings", "Rarity", "Corrupted", "Item level", "+78 total maximum Life", "+40% total Elemental Resistance", "Explicit"]) expect(app.texts()).toContain(text);
  expect(app.accessibility("label:+78 to maximum Life")?.checked).toBe("false");
  expect(app.accessibility("label:+78 total maximum Life")?.checked).toBe("true");
  await app.wait(300);
  expect(app.asked).toHaveLength(0);
  await app.press("text:Search");
  await app.waitUntil(() => app.asked.length === 1, { timeout: 20000 });
  const q = app.asked[0].search.query;
  expect(q.type).toBeUndefined();
  expect(q.filters.type_filters.filters.category).toEqual({ option: "accessory.ring" });
  expect(q.name).toBeUndefined();
  expect(q.filters.type_filters.filters.rarity).toEqual({ option: "nonunique" });
  expect(q.stats[0].filters).toEqual([
    { id: "pseudo.pseudo_total_life", value: { min: 70.2 }, disabled: false },
    { id: "pseudo.pseudo_total_elemental_resistance", value: { min: 36 }, disabled: false },
    { id: "explicit.stat_2250533757", value: { min: 22.5 }, disabled: false },
  ]);
  await app.waitFor("text:Matched", { timeout: 10000 });
  // changed: the total off, its fire resistance on, by the ring's base; the last results stay, nothing asked till Search
  await app.press("label:+40% total Elemental Resistance");
  await app.press("label:+40% to Fire Resistance");
  await app.press("label:Type: Rings");
  await app.waitFor("text:Results of the last search: press Search for these filters.", { timeout: 5000 });
  expect(app.texts()).toContain("Matched");
  await app.wait(300);
  expect(app.asked).toHaveLength(1);
  await app.press("text:Search");
  await app.waitUntil(() => app.asked.length === 2, { timeout: 20000 });
  const q2 = app.asked[1].search.query;
  expect(q2.type).toBe("Ruby Ring");
  expect(q2.filters.type_filters.filters.category).toBeUndefined();
  expect(q2.stats[0].filters.map((f: { id: string }) => f.id)).toEqual(["pseudo.pseudo_total_life", "explicit.stat_3372524247", "explicit.stat_2250533757"]);
});

test("a rare is searched as it opens, by its first filters and instant buyout; Exact searches it by its own mods at their rolls", async () => {
  const app = await start();
  await app.waitFor("Nothing checked yet", { timeout: 15000 });
  await app.type("label:Copied", "Item Class: Rings|Rarity: Rare|Doom Loop|Ruby Ring|--------|Item Level: 81|--------|+78 to maximum Life|+40% to Fire Resistance");
  await app.press("text:Run check");
  await app.waitUntil(() => app.asked.length === 1, { timeout: 20000 });
  expect(app.asked[0].search.query.status).toEqual({ option: "securable" });
  expect(app.asked[0].search.query.stats[0].filters.map((f: { id: string }) => f.id)).toEqual(["pseudo.pseudo_total_life", "pseudo.pseudo_total_elemental_resistance"]);
  await app.press("preset-exact");
  await app.waitUntil(() => app.asked.length === 2, { timeout: 20000 });
  expect(app.asked[1].search.query.type).toBe("Ruby Ring");
  expect(app.asked[1].search.query.stats[0].filters).toEqual([
    { id: "explicit.stat_3299347043", value: { min: 78 }, disabled: false },
    { id: "explicit.stat_3372524247", value: { min: 40 }, disabled: false },
  ]);
  await app.press("preset-quick");
  await app.waitUntil(() => app.asked.length === 3, { timeout: 20000 });
  expect(app.asked[2].search.query).toEqual(app.asked[0].search.query);
});

test("a rare with nothing ticked waits for Search, its base alone telling nothing", async () => {
  const app = await start(undefined, { "pricecheck.settings": JSON.stringify({ tick: "none" }) });
  await app.waitFor("Nothing checked yet", { timeout: 15000 });
  await app.type("label:Copied", "Item Class: Rings|Rarity: Rare|Doom Loop|Ruby Ring|--------|Item Level: 81|--------|+78 to maximum Life");
  await app.press("text:Run check");
  await app.waitFor("text:Tick the mods to search by, then Search.", { timeout: 20000 });
  await app.wait(300);
  expect(app.asked).toHaveLength(0);
});

test("a unique with mods opens on them, its explicit mods ticked; searched only by Search", async () => {
  const app = await start(undefined, WAITS);
  await app.waitFor("Nothing checked yet", { timeout: 15000 });
  await app.type("label:Copied", "Item Class: Belts|Rarity: Unique|Headhunter|Leather Belt|--------|Item Level: 84|--------|{ Unique Modifier — Life }|+60(50-60) to maximum Life");
  await app.press("text:Run check");
  await app.waitFor("label:+60 to maximum Life", { timeout: 20000 });
  expect(app.accessibility("label:+60 to maximum Life")?.checked).toBe("true");
  await app.wait(300);
  expect(app.asked).toHaveLength(0);
  await app.press("text:Search");
  await app.waitUntil(() => app.asked.length === 1, { timeout: 20000 });
  expect(app.asked[0].search.query).toMatchObject({ name: "Headhunter", type: "Leather Belt" });
  expect(app.asked[0].search.query.stats[0].filters).toEqual([{ id: "explicit.stat_3299347043", value: { min: 60 }, disabled: false }]);
});

test("an item's links are searched as at least so many, typed", async () => {
  const app = await start();
  await app.waitFor("Nothing checked yet", { timeout: 15000 });
  await app.type("label:Copied", "Item Class: Body Armours|Rarity: Unique|Tabula Rasa|Simple Robe|--------|Sockets: W-W-W-W-W-W|--------|Item Level: 70");
  await app.press("text:Run check");
  await app.waitUntil(() => app.asked.length === 1, { timeout: 20000 });
  // six links: ticked, at least six
  expect(app.asked[0].search.query.filters.socket_filters.filters.links).toEqual({ min: 6 });
  expect(app.value("label:Links min")).toBe("6");
  await app.clear("label:Links min");
  await app.type("label:Links min", "5");
  await app.press("text:Search");
  await app.waitUntil(() => app.asked.length === 2, { timeout: 20000 });
  expect(app.asked[1].search.query.filters.socket_filters.filters.links).toEqual({ min: 5 });
});

test("a currency is priced by the bulk exchange, cheapest for one first, with what the stack is worth", async () => {
  const app = await start();
  await app.waitFor("Nothing checked yet", { timeout: 15000 });
  await app.type("label:Copied", "Item Class: Stackable Currency|Rarity: Currency|Divine Orb|--------|Stack Size: 3/20");
  await app.press("text:Run check");
  await app.waitFor("text:You have × 3 → 510", { timeout: 20000 });
  const texts = app.texts();
  for (const text of ["Each, Chaos Orb", "Pay / get", "Stock", "Fulfill", "170", "170 / 1", "175", "350 / 2", "30 min ago", "2 h ago", "Stack × 20 → 3400"]) expect(texts).toContain(text);
  // cheapest first
  expect(texts.indexOf("170 / 1")).toBeLessThan(texts.indexOf("350 / 2"));
  expect(app.bulk[0]).toMatchObject({ realm: "pc", league: "Keepers", want: "divine", have: ["chaos"], status: "online" });
  expect(app.asked).toHaveLength(0);
  await app.press("label:Online only");
  await app.wait(500);
  expect(app.bulk).toHaveLength(1);
  await app.press("text:Search");
  await app.waitUntil(() => app.bulk.length === 2, { timeout: 20000 });
  expect(app.bulk[1]).toMatchObject({ status: "any" });
});

test("Tencent's site has no bulk exchange: a currency is searched there as an item", async () => {
  const app = await start(() => ({ total: 1, url: "u", listings: [listing(170, "chaos", "a")] }), { "market.realm": JSON.stringify({ poe1: "tencent" }) });
  await app.waitFor("Nothing checked yet", { timeout: 15000 });
  await app.type("label:Copied", "物品类别: 可堆叠通货|稀 有 度: 通货|神圣石|--------|堆叠数量: 3/20");
  await app.press("text:Run check");
  await app.waitFor("text:You have × 3 → 510", { timeout: 20000 });
  expect(app.asked[0]).toMatchObject({ realm: "tencent", search: { query: { type: "神圣石" } } });
  expect(app.bulk).toHaveLength(0);
});

test("the currency prices are asked in is each game's: Path of Exile 2's site knows no chaos_divine", async () => {
  // kept as one for both games, before each had its own
  const kept = { "pricecheck.settings": JSON.stringify({ currency: "chaos_divine" }) };
  const unique = "Item Class: Belts|Rarity: Unique|Headhunter|Leather Belt|--------|Item Level: 84";
  const two = await start(undefined, kept, POE2);
  await two.waitFor("Nothing checked yet", { timeout: 15000 });
  await two.type("label:Copied", unique);
  await two.press("text:Run check");
  await two.waitUntil(() => two.asked.length === 1, { timeout: 20000 });
  expect(two.asked[0]!.league).toBe("Conquerors of Wraeclast");
  expect(two.asked[0]!.search.query.filters?.trade_filters).toBeUndefined();
  const one = await start(undefined, kept);
  await one.waitFor("Nothing checked yet", { timeout: 15000 });
  await one.type("label:Copied", unique);
  await one.press("text:Run check");
  await one.waitUntil(() => one.asked.length === 1, { timeout: 20000 });
  expect(one.asked[0]!.search.query.filters.trade_filters.filters.price).toEqual({ option: "chaos_divine" });
});

test("a league locked to in the title bar is searched in, and one that has ended is said, not swapped for the current", async () => {
  const unique = "Item Class: Belts|Rarity: Unique|Headhunter|Leather Belt|--------|Item Level: 84";
  const locked = await start(undefined, { "market.league": JSON.stringify({ pc: "Standard" }) });
  await locked.waitFor("Nothing checked yet", { timeout: 15000 });
  await locked.type("label:Copied", unique);
  await locked.press("text:Run check");
  await locked.waitUntil(() => locked.asked.length === 1, { timeout: 20000 });
  expect(locked.asked[0]!.league).toBe("Standard");
  const ended = await start(undefined, { "market.league": JSON.stringify({ pc: "Mercenaries" }) });
  await ended.waitFor("Nothing checked yet", { timeout: 15000 });
  await ended.type("label:Copied", unique);
  await ended.press("text:Run check");
  await ended.waitFor("text:No price: The league locked to in the title bar, Mercenaries, is no longer on the trade site: choose another there.", { timeout: 20000 });
  expect(ended.asked).toHaveLength(0);
});

test("the site's failure is said, not waited on", async () => {
  const app = await start(() => ({ error: "rate-limited:42" }));
  await app.waitFor("Nothing checked yet", { timeout: 15000 });
  await app.type("label:Copied", "Item Class: Belts|Rarity: Unique|Headhunter|Leather Belt");
  await app.press("text:Run check");
  await app.waitFor("text:No price: The trade site asks to wait 42 s before searching again", { timeout: 20000 });
  await app.press("text:Retry");
  await app.waitUntil(() => app.asked.length === 2, { timeout: 20000 });
});

test("POE2 reopens the panel for each new copy of the same item", async () => {
  let sequence = 1;
  let reads = 0;
  const app = await start(undefined, { "pricecheck.settings": JSON.stringify({ watch: true }) }, POE2, () => {
    reads++;
    return sequence;
  });
  await app.waitUntil(() => reads >= 2, { timeout: 15000 });
  for (let i = 1; i <= 3; i++) {
    sequence++;
    const id = `price-check-${i}`;
    await app.waitUntil(() => app.asked.length === i, { timeout: 3000 });
    await app.waitUntil(() => app.windowIds().includes(id), { timeout: 3000 });
    await app.window(id).pressClose();
    await app.waitUntil(() => !app.windowIds().includes(id));
  }
  await app.wait(600);
  expect(app.asked).toHaveLength(3);
});

test("the character followed: its league; one the site does not trade is said; one not known leaves the current league, said so", async () => {
  const following = async (active?: () => object) => {
    const app = await start(undefined, { "market.follow": JSON.stringify({ pc: "A#1" }) }, POE1, undefined, active);
    await app.waitFor("Nothing checked yet", { timeout: 15000 });
    await app.type("label:Copied", "Item Class: Belts|Rarity: Unique|Headhunter|Leather Belt|--------|Item Level: 84");
    await app.press("text:Run check");
    return app;
  };
  const known = await following(() => ({ name: "Exile", league: "Standard" }));
  await known.waitUntil(() => known.asked.length === 1, { timeout: 20000 });
  expect(known.asked[0]!.league).toBe("Standard");
  const solo = await following(() => ({ name: "Solo", league: "SSF Keepers" }));
  await solo.waitUntil(() => solo.texts().some((s) => s.includes("no market for Solo's league, SSF Keepers")), { timeout: 20000 });
  expect(solo.asked).toHaveLength(0);
  const unknown = await following();
  await unknown.waitUntil(() => unknown.asked.length === 1, { timeout: 20000 });
  expect(unknown.asked[0]!.league).toBe("Keepers");
  await unknown.waitUntil(() => unknown.texts().some((s) => s.includes("could not be told")));
});

test("the hotkey and the clipboard are off until turned on, and kept", async () => {
  const app = await start();
  await app.waitFor("Nothing checked yet", { timeout: 15000 });
  await app.press("label:Price every item copied");
  await app.waitUntil(() => JSON.parse(app.storage()["pricecheck.settings"] ?? "{}").watch === true, { timeout: 5000 });
  expect(JSON.parse(app.storage()["pricecheck.settings"]).hotkey).toBe(false);
});
