// Which market the market shows: the game chosen for the whole app, and the realm chosen for it (the one market realm of each game, chosen in the
// build editor's header or here: editor/market-realm.ts). Tencent's realm is priced from poecurrency.top, read from
// Tencent's own exchange; the others from poe.ninja (Kakao's realm is the official one's market). Each market keeps its
// files apart (`market` and `history` for Path of Exile 1's on poe.ninja, as before there were others), and has its
// base unit: Path of Exile 1's chaos orb, Path of Exile 2's exalted orb.
import { isTencent, loadMarketRealm, marketRealm } from "../../editor/market-realm";
import { appGame } from "../../app-settings";

export type Game = "poe1" | "poe2";
export type MarketKey = "poe1" | "poe1-tencent" | "poe2" | "poe2-tencent";

export interface MarketSource {
  key: MarketKey;
  game: Game;
  tencent: boolean;
  /** The base unit prices are in (`Price.chaos` holds it): `c` for chaos orbs, `ex` for exalted orbs. */
  unit: "c" | "ex";
  /** Where its market is kept, and its days. */
  folder: string;
  history: string;
}

export function sourceOf(game: Game, tencent: boolean): MarketSource {
  const key = `${game}${tencent ? "-tencent" : ""}` as MarketKey;
  const own = key === "poe1" ? "" : `-${key}`;
  return { key, game, tencent, unit: game === "poe2" ? "ex" : "c", folder: `market${own}`, history: `history${own}` };
}

/** The game the market shows: the one chosen for the whole app (app-settings.ts). Reactive. */
export const marketGame = (): Game => appGame();

/** The market shown: its game, and the realm chosen for that game. Reactive. */
export const currentSource = (): MarketSource => sourceOf(appGame(), isTencent(marketRealm(appGame())));

/** As `currentSource`, once the game and the realm chosen in an earlier run are read. */
export async function loadSource(): Promise<MarketSource> {
  return sourceOf(appGame(), isTencent(await loadMarketRealm(appGame())));
}
