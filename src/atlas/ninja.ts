// poe.ninja's popular Atlas trees (core/ninja.ts reads its replies): the leagues once, then a league's trees each
// time one is chosen, kept while POBT runs. poe.ninja is asked as the market asks it (its User-Agent).
import { signal } from "nsh";
import { AGENT } from "../market/data/ninja";
import { NINJA_API, type NinjaLeague, type NinjaTree, parseLeagues, parseSearch, parseSnapshot, searchUrl } from "./core/ninja";

export const leagues = signal<NinjaLeague[]>([]);
export const league = signal<string | null>(null);
export const popular = signal<NinjaTree[]>([]);
export const loadingPopular = signal(false);
export const popularError = signal<string | null>(null);

const kept = new Map<string, NinjaTree[]>();
const headers = { "user-agent": AGENT };

async function get(url: string): Promise<Response> {
  const r = await fetch(url, { headers });
  if (!r.ok) throw new Error(`poe.ninja: HTTP ${r.status}`);
  return r;
}

let asked: Promise<void> | undefined;

/** Lists the leagues and the first one's trees, once. */
export function startPopular(): Promise<void> {
  asked ??= (async () => {
    try {
      const list = parseLeagues(await (await get(`${NINJA_API}/data/atlas-tree-index-state`)).json());
      leagues.set(list);
      if (list[0]) await choose(list[0].url);
    } catch (e) {
      popularError.set(String(e instanceof Error ? e.message : e));
      asked = undefined;
    }
  })();
  return asked;
}

/** Shows the trees of league `url` (asking poe.ninja unless they were already, or `fresh`). */
export async function choose(url: string, fresh = false) {
  league.set(url);
  popularError.set(null);
  const have = kept.get(url);
  if (have && !fresh) {
    popular.set(have);
    return;
  }
  popular.set([]);
  loadingPopular.set(true);
  try {
    const snap = parseSnapshot(await (await get(`${NINJA_API}/data/atlas-tree-snapshot-versions?league=${encodeURIComponent(url)}`)).json());
    if (!snap) throw new Error("poe.ninja has no atlas trees for this league yet");
    const trees = parseSearch(new Uint8Array(await (await get(searchUrl(snap))).arrayBuffer()));
    kept.set(url, trees);
    if (league() === url) popular.set(trees);
  } catch (e) {
    if (league() === url) popularError.set(String(e instanceof Error ? e.message : e));
  } finally {
    if (league() === url) loadingPopular.set(false);
  }
}

/** The league's page on poe.ninja. */
export const ninjaPage = (url: string) => `https://poe.ninja/poe1/atlas-trees/${url}`;
