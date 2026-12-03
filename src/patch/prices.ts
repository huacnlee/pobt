// The price patch's prices, fetched (core.ts makes them labels):
//
// - The official realm's (and Kakao's, the same market): poe.ninja's, through the market's cache (src/market/data
//   cache.ts), so a page the market fetched less than 50 minutes ago is not asked again, and poe.ninja is asked as
//   politely as the market asks it. Path of Exile 1's pages are the market's own.
// - Tencent's: poecurrency.top's.
import { getPage } from "../market/data/cache";
import { parsePage, sources } from "../market/core/ninja";
import { fromPoe1, fromPoe2, fromPoecurrency, type Game, POE2_EXCHANGE, POE2_UNIQUES, type Poe2Exchange, type Poe2Stash, type PriceSet } from "./core";

const NINJA = "https://poe.ninja";
const POECURRENCY = "https://poecurrency.top/api/summary";
const FRESH_MS = 50 * 60_000;

async function ninjaJson(url: string): Promise<unknown> {
  return (await getPage(url, { freshMs: FRESH_MS })).json();
}

/** poe.ninja's challenge league of `game`: the first that is neither Standard nor a hardcore one. */
async function ninjaLeague(game: Game): Promise<string> {
  const state = (await ninjaJson(`${NINJA}/${game}/api/data/index-state`)) as { economyLeagues: { name: string }[] };
  return state.economyLeagues.find((l) => !/^(Standard|Hardcore)$|Hardcore|^HC /i.test(l.name))?.name ?? "Standard";
}

async function ninjaPoe1(): Promise<PriceSet> {
  const league = await ninjaLeague("poe1");
  const prices = [];
  for (const source of sources(league).filter((s) => s.kind !== "base")) prices.push(...parsePage(source, await ninjaJson(source.url)));
  return fromPoe1(league, prices, new Date().toISOString());
}

async function ninjaPoe2(): Promise<PriceSet> {
  const league = await ninjaLeague("poe2");
  const q = (type: string) => `league=${encodeURIComponent(league)}&type=${type}`;
  // A page poe.ninja has not (a kind of item gone from the league) is left out.
  const pages = async <T>(kind: string, types: string[]) => {
    const out: T[] = [];
    for (const type of types) {
      const page = await ninjaJson(`${NINJA}/poe2/api/economy/${kind}/current/${kind === "stash" ? "item/" : ""}overview?${q(type)}`).catch(() => null);
      if (page) out.push(page as T);
    }
    return out;
  };
  const exchange = await pages<Poe2Exchange>("exchange", POE2_EXCHANGE);
  const stash = await pages<Poe2Stash>("stash", POE2_UNIQUES);
  return fromPoe2(league, exchange, stash, new Date().toISOString());
}

async function poecurrency(game: Game): Promise<PriceSet> {
  const url = `${POECURRENCY}?version=${game === "poe2" ? 2 : 1}`;
  const response = await fetch(url, { headers: { accept: "application/json" } });
  if (!response.ok) throw new Error(`poecurrency.top: HTTP ${response.status}`);
  return fromPoecurrency(game, (await response.json()) as Parameters<typeof fromPoecurrency>[1]);
}

/** The prices for a game's client: Tencent's from poecurrency.top, the others' from poe.ninja. */
export function pricesFor(game: Game, tencent: boolean): Promise<PriceSet> {
  if (tencent) return poecurrency(game);
  return game === "poe2" ? ninjaPoe2() : ninjaPoe1();
}
