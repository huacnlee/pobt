// The market: the realm whose trade site POBT buys and prices in, one choice per game for everything (the timeless
// jewels' trade links, the price check, and what POBT Pro adds to the build editor's header chooses it), and its league:
// the current one its site lists, or one the player locked to in the title bar (Standard, hardcore…); the bridge tells
// the browser extension (its /v1/status). Kept across runs; until one is chosen, the realm the language plays on.
import { signal, Storage } from "nsh";
import { Pob } from "pobt/native";
import { chosenLeague, type Followed, followedLeague } from "./leagues";
import { language } from "./i18n";
import { s } from "./pages/items/strings";
import type { Game } from "./session";

/** A trade site: the realm POBT names it by, its host, the realm in the site's terms and where it lists its leagues. */
export type Realm = { id: string; host: string; realm: string; leagues: string };

export type League = { id: string; text: string };

/** The trade sites of a game, in their order, by the ids POBT Pro's trade searches and prices use too. */
export function realmsOf(game: Game): Realm[] {
  const two = game === "poe2";
  const api = two ? "api/trade2/data/leagues" : "api/trade/data/leagues";
  const realm = two ? "poe2" : "pc";
  const site = (id: string, host: string): Realm => ({ id: two ? (id === "pc" ? "poe2" : `${id}-poe2`) : id, host, realm, leagues: host + api });
  return [
    site("pc", "https://www.pathofexile.com/"),
    site("tencent", "https://poe.game.qq.com/"),
    site("garena", "https://pathofexile.tw/"),
    site("kakao", "https://poe.kakaogames.com/"),
  ];
}

/** The site each language plays on, by a part of its host. */
const HOSTS: Record<string, string> = { "zh-rCN": "qq.com", "zh-rTW": "pathofexile.tw", "ko-KR": "kakaogames" };

/** The realm a language plays on, of those the game has. */
export function realmFor(realms: Realm[]): string {
  const host = HOSTS[language() ?? ""];
  return (host && realms.find((r) => r.host.includes(host))?.id) || realms[0]?.id || "pc";
}

/** A realm's name: 国际服, 腾讯服, 台服, 韩服. */
export function realmName(r: Realm): string {
  if (isTencent(r)) return s("realmTencent");
  if (r.host.includes("pathofexile.tw")) return s("realmTaiwan");
  if (r.host.includes("kakaogames")) return s("realmKorea");
  return s("realmOfficial");
}

/** The name of a realm by its id (the bridge's `pc`, `tencent-poe2`, ...). */
export const realmNameOf = (id: string) => realmName(realmsOf(id.endsWith("poe2") ? "poe2" : "poe1").find((r) => r.id === id) ?? realmsOf("poe1")[0]!);

/** A trade site's own page (its search, empty). */
export const siteUrl = (r: Realm) => `${r.host}${r.realm === "poe2" ? "trade2" : "trade"}`;

/** Whether a realm is Tencent's: its sites name items in Chinese. */
export const isTencent = (r: Realm) => r.host.includes("qq.com");

/** A trade search made for the official site (its JSON `{ query, sort }`: English names, the official stat ids) as
 * realm `r`'s site takes it: Tencent's finds nothing by an English name or by a stat it does not list, so there its
 * names are Tencent's and those stats are left out (Pob.tencentQuery). */
export const siteQuery = (r: Realm, query: string): string =>
  isTencent(r) ? Pob.tencentQuery(r.realm === "poe2" ? "poe2" : "poe1", query) : query;

/** The language realm `r`'s market names items in, as `Pob.gameNames` takes it: Tencent's Chinese, the official
 * site's English, another realm's the language in use. */
export const marketLanguage = (r: Realm): string => (isTencent(r) ? "zh-rCN" : r.host === "https://www.pathofexile.com/" ? "" : (language() ?? ""));

/** The leagues a site lists for its realm (its /api/trade/data/leagues). The official site may answer an app with a
 * Cloudflare check: Kakao's site serves the same realm, so its list (the same league ids) stands in for it. */
export async function leaguesOf(realm: Realm, all: Realm[]): Promise<League[]> {
  const list = async (url: string) => {
    const res = await fetch(url, { headers: { accept: "application/json" } });
    if (!res.ok) throw new Error(`HTTP ${res.status}`);
    const body = (await res.json()) as { result?: { id: string; text?: string; realm?: string }[] };
    return (body.result ?? []).filter((l) => !l.realm || l.realm === realm.realm);
  };
  try {
    return (await list(realm.leagues)).map((l) => ({ id: l.id, text: l.text || l.id }));
  } catch (e) {
    const kakao = all.find((r) => r.host.includes("kakaogames") && r.realm === realm.realm);
    if (realm.host !== "https://www.pathofexile.com/" || !kakao) throw e;
    // Kakao's names are Korean: the official site's are the ids
    return (await list(kakao.leagues)).map((l) => ({ id: l.id, text: l.id }));
  }
}

// ---- the realm chosen

const KEY = "market.realm";
const LEAGUE_KEY = "market.league";
const FOLLOW_KEY = "market.follow";
const chosen = signal<Partial<Record<Game, string>>>({});
/** The league locked to on each realm's site, by the realm's id (a realm's leagues are its own); none: the current. */
const locks = signal<Record<string, string>>({});
/** The account whose character's league each realm's market follows (its name as accounts.json keeps it, Tencent's ""),
 * by the realm's id, in place of a lock. */
const follows = signal<Record<string, string>>({});
let loading: Promise<void> | null = null;

/** Reads the realms chosen, once: before there was one choice, the weighted search kept its own (trade.search.<game>). */
function load(): Promise<void> {
  loading ??= (async () => {
    const kept = JSON.parse((await Storage.getItem(KEY).catch(() => null)) ?? "{}") as Partial<Record<Game, string>>;
    for (const game of ["poe1", "poe2"] as const) {
      if (kept[game]) continue;
      const old = JSON.parse((await Storage.getItem(`trade.search.${game}`).catch(() => null)) ?? "{}") as { realm?: string };
      if (old.realm) kept[game] = old.realm;
    }
    chosen.update((now) => ({ ...kept, ...now }));
    const locked = JSON.parse((await Storage.getItem(LEAGUE_KEY).catch(() => null)) ?? "{}") as Record<string, string>;
    locks.update((now) => ({ ...locked, ...now }));
    const following = JSON.parse((await Storage.getItem(FOLLOW_KEY).catch(() => null)) ?? "{}") as Record<string, string>;
    follows.update((now) => ({ ...following, ...now }));
    tellBridge();
  })();
  return loading;
}

/** Gives the bridge the realm of each game, for the extension. */
function tellBridge() {
  Pob.bridgeMarket(JSON.stringify({ poe1: marketRealm("poe1").id, poe2: marketRealm("poe2").id }));
}

/** The realm chosen for `game`, else the language's. Reactive. */
export function marketRealm(game: Game): Realm {
  void load();
  const list = realmsOf(game);
  const id = chosen()[game];
  return list.find((r) => r.id === id) ?? list.find((r) => r.id === realmFor(list))!;
}

/** As `marketRealm`, once what was chosen in an earlier run is read. */
export async function loadMarketRealm(game: Game): Promise<Realm> {
  await load();
  return marketRealm(game);
}

/** Chooses realm `id` for `game`. */
export function chooseMarketRealm(game: Game, id: string) {
  chosen.update((now) => ({ ...now, [game]: id }));
  tellBridge();
  void Storage.setItem(KEY, JSON.stringify(chosen())).catch(() => {});
}

// ---- its league

const lists = signal<Record<string, League[] | null>>({});
const asked = new Map<string, Promise<League[]>>();

/** The leagues realm `r`'s site lists, asked once per run (again after a failure). */
export function leagueList(r: Realm): Promise<League[]> {
  let l = asked.get(r.id);
  if (!l) {
    l = leaguesOf(r, realmsOf(r.realm === "poe2" ? "poe2" : "poe1"));
    asked.set(r.id, l);
    l.then(
      (list) => lists.update((x) => ({ ...x, [r.id]: list })),
      () => {
        asked.delete(r.id);
        lists.update((x) => ({ ...x, [r.id]: [] }));
      },
    );
  }
  return l;
}

/** The leagues of the realm chosen for `game`: undefined while asked, empty when its site listed none. Reactive. */
export function marketLeagues(game: Game): League[] | undefined {
  const r = marketRealm(game);
  void leagueList(r);
  return lists()[r.id] ?? undefined;
}

// ---- the character followed

/** The character each account followed plays, by `<realm>|<account>`, as its site last said. */
const followed = signal<Record<string, Followed>>({});
const askedActive = new Map<string, { at: number; asked: Promise<void> }>();
/** How long the character an account plays is taken as known: its site counts the calls. */
const FRESH = 60_000;

/** Asks which character `account` of `realm` plays, when it was last asked more than `fresh` ms ago. The character
 * known before stays when the site could not be reached. */
function askActive(realm: string, account: string, fresh = FRESH): Promise<void> {
  const key = `${realm}|${account}`;
  const last = askedActive.get(key);
  if (last && Date.now() - last.at < fresh) return last.asked;
  const asked = (async () => {
    const answer = await Pob.accountActive(realm, account)
      .then((json) => JSON.parse(json || '{"error":"unknownCharacter"}') as Followed)
      .catch((e): Followed => ({ error: String(e) }));
    const passing = "error" in answer && /^(network|rateLimited)/.test(answer.error);
    followed.update((all) => (passing && all[key] ? all : { ...all, [key]: answer }));
  })();
  askedActive.set(key, { at: Date.now(), asked });
  return asked;
}

/** The accounts whose character realm `id`'s market can follow (their names): those of the Characters page whose site
 * says which character is played. Not a WeGame share link, which is one character, anyone's. Tencent's have no name:
 * the first is the one used. */
export function followAccounts(id: string): string[] {
  if (!["pc", "tencent", "poe2"].includes(id)) return [];
  const kept = JSON.parse(Pob.accounts() || "[]") as { realm: string; name: string }[];
  return [...new Set(kept.filter((a) => a.realm === id).map((a) => a.name))];
}

/** The account whose character realm `id`'s market follows; null: none. Reactive. */
export function followOf(id: string): string | null {
  void load();
  return follows()[id] ?? null;
}

/** The league realm `id`'s market takes from the character followed, of those its site lists; null when it follows
 * none, undefined while the account is asked. Reactive. */
export function followState(id: string, list: League[]): ReturnType<typeof followedLeague> | null | undefined {
  const account = followOf(id);
  if (account === null) return null;
  void askActive(id, account, Infinity);
  const known = followed()[`${id}|${account}`];
  return known ? followedLeague(list, known) : undefined;
}

/** Has the market of `game`'s realm follow the character played on `account`. */
export function followMarketLeague(game: Game, account: string) {
  lockMarketLeague(game, null);
  const realm = marketRealm(game).id;
  follows.update((now) => ({ ...now, [realm]: account }));
  void Storage.setItem(FOLLOW_KEY, JSON.stringify(follows())).catch(() => {});
  void askActive(realm, account, 0);
}

/** The league of the realm chosen for `game`: the followed character's or the one locked to, else the current one its site lists; null while
 * asked, when it lists none, or when the league locked to has ended. Reactive. */
export function marketLeague(game: Game): string | null {
  const list = marketLeagues(game);
  const follow = list && followState(marketRealm(game).id, list);
  if (follow !== null) return follow?.league ?? null;
  return list ? chosenLeague(list, locks()[marketRealm(game).id]).league : null;
}

/** The league locked to on the realm chosen for `game`; null: its current one. Reactive. */
export function marketLeagueLock(game: Game): string | null {
  void load();
  return locks()[marketRealm(game).id] ?? null;
}

/** The league locked to on realm `id`'s site; null: its current one. Reactive. */
export const leagueLockOf = (id: string): string | null => locks()[id] ?? null;

/** Locks the market of `game`'s realm to league `id`, or (null) has it follow the current league its site lists; no
 * character is followed any more. */
export function lockMarketLeague(game: Game, id: string | null) {
  const realm = marketRealm(game).id;
  if (realm in follows()) {
    follows.update(({ [realm]: _, ...rest }) => rest);
    void Storage.setItem(FOLLOW_KEY, JSON.stringify(follows())).catch(() => {});
  }
  locks.update((now) => {
    const next = { ...now };
    if (id) next[realm] = id;
    else delete next[realm];
    return next;
  });
  void Storage.setItem(LEAGUE_KEY, JSON.stringify(locks())).catch(() => {});
}

/** The league realm `r`'s market searches in, once its site's list is known: the one locked to or the current one
 * (`chosenLeague`), or the followed character's (`followedLeague`), asked for again when it was last a while ago. */
export async function loadLeague(r: Realm): Promise<ReturnType<typeof chosenLeague> & { character?: string | null }> {
  await load();
  const account = follows()[r.id];
  const [list] = await Promise.all([leagueList(r).catch(() => [] as League[]), account === undefined ? undefined : askActive(r.id, account)]);
  if (account !== undefined) return followedLeague(list, followed()[`${r.id}|${account}`]);
  return chosenLeague(list, locks()[r.id]);
}

/** The realm chosen for `game` and its league (null when its site lists none, or the league locked to has ended),
 * once both are known. */
export async function loadMarket(game: Game): Promise<{ realm: Realm; league: string | null }> {
  const realm = await loadMarketRealm(game);
  return { realm, league: (await loadLeague(realm)).league };
}
