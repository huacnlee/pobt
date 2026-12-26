// The trade sites the guides' links open, and the leagues of each: the current one first, which is the one they open in
// until the reader picks another, then the permanent one. Change them here when a league starts (each site lists its
// own at api/trade/data/leagues and api/trade2/data/leagues; the official one does not answer a build machine).

export type Game = "poe1" | "poe2";
export type RealmId = "official" | "tencent";

export const HOSTS: Record<RealmId, string> = { official: "https://www.pathofexile.com/", tencent: "https://poe.game.qq.com/" };

/** As each site lists them, on 2026-12-26. */
export const LEAGUES: Record<RealmId, Record<Game, [string, ...string[]]>> = {
  official: { poe1: ["Covens", "Standard"], poe2: ["Conquerors of Wraeclast", "Standard"] },
  tencent: { poe1: ["S31赛季", "永久"], poe2: ["瓦尔克拉斯征服者", "永久"] },
};
