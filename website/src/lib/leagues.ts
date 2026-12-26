// The trade sites the guides' purchase links open, and the league they open in until the reader writes another: change
// it here when a league starts. A guide's page keeps the reader's own choice (scripts/guide.ts).

export type Game = "poe1" | "poe2";
export type RealmId = "official" | "tencent";

export const HOSTS: Record<RealmId, string> = { official: "https://www.pathofexile.com/", tencent: "https://poe.game.qq.com/" };

/** As each site lists them, on 2026-12-26. */
export const LEAGUES: Record<RealmId, Record<Game, string>> = {
  official: { poe1: "Covens", poe2: "Conquerors of Wraeclast" },
  tencent: { poe1: "S31赛季", poe2: "瓦尔克拉斯征服者" },
};
