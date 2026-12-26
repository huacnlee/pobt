// The trade sites the guides' links open, and the leagues of each: the current one first, which is the one they open in,
// then the permanent one (leagues.json, by scripts/guide-leagues.mjs, read again before each build). Between two
// leagues the permanent one is first, so a link always opens.
import list from "./leagues.json";

export type Game = "poe1" | "poe2";
export type RealmId = "official" | "tencent";

export const HOSTS: Record<RealmId, string> = { official: "https://www.pathofexile.com/", tencent: "https://poe.game.qq.com/" };

/** The day they were read. A league is over in a few months: a list older than `LEAGUE_DAYS` fails the site's tests. */
export const LEAGUES_CHECKED: string = list.checked;
export const LEAGUE_DAYS = 90;
export const LEAGUES = list.leagues as unknown as Record<RealmId, Record<Game, [string, ...string[]]>>;
