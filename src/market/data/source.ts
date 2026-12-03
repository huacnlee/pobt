// Which market the market shows: a game, and the realm chosen for it (the one market realm of each game, chosen in the
// build editor's header or here: editor/market-realm.ts). Tencent's realm is priced from poecurrency.top, read from
// Tencent's own exchange; the others from poe.ninja (Kakao's realm is the official one's market). Each market keeps its
// files apart (`market` and `history` for Path of Exile 1's on poe.ninja, as before there were others), and has its
// base unit: Path of Exile 1's chaos orb, Path of Exile 2's exalted orb.
import { signal, Storage } from "nsh";
import { isTencent, loadMarketRealm, marketRealm } from "../../editor/market-realm";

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

const GAME_KEY = "market.game";
const game = signal<Game>("poe1");
let loaded: Promise<void> | null = null;

/** Reads the game the market last showed, once. */
export function loadGame(): Promise<void> {
  loaded ??= Storage.getItem(GAME_KEY)
    .then((g) => {
      if (g === "poe1" || g === "poe2") game.set(g);
    })
    .catch(() => {});
  return loaded;
}

/** The game the market shows. Reactive. */
export const marketGame = (): Game => game();

export function chooseGame(g: Game) {
  game.set(g);
  void Storage.setItem(GAME_KEY, g).catch(() => {});
}

/** The market shown: its game, and the realm chosen for that game. Reactive. */
export const currentSource = (): MarketSource => sourceOf(game(), isTencent(marketRealm(game())));

/** As `currentSource`, once the game and the realm chosen in an earlier run are read. */
export async function loadSource(): Promise<MarketSource> {
  await loadGame();
  return sourceOf(game(), isTencent(await loadMarketRealm(game())));
}
