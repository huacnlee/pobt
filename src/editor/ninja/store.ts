// poe.ninja's build index of each game, asked for when the build list's Popular is shown and kept for half an hour
// while POBT runs: one small page, asked as the market asks poe.ninja (its User-Agent).
import { signal } from "nsh";
import { AGENT } from "../../market/data/ninja";
import { type NinjaBuildLeague, type NinjaGame, ninjaApi, parseBuildIndex } from "./core";

const KEEP_MS = 30 * 60_000;

export const ninjaLeagues = signal<NinjaBuildLeague[]>([]);
export const ninjaLoading = signal(false);
export const ninjaError = signal<string | null>(null);

const kept = new Map<NinjaGame, { at: number; leagues: NinjaBuildLeague[] }>();
let asking: { game: NinjaGame; done: Promise<void> } | undefined;

/** Shows `game`'s leagues: those kept if fresh (unless `fresh`), else poe.ninja's. */
export function loadNinjaLeagues(game: NinjaGame, fresh = false): Promise<void> {
  const have = kept.get(game);
  if (have && !fresh && Date.now() - have.at < KEEP_MS) {
    ninjaLeagues.set(have.leagues);
    ninjaError.set(null);
    return Promise.resolve();
  }
  if (asking?.game === game) return asking.done;
  ninjaLeagues.set(have?.leagues ?? []);
  ninjaLoading.set(true);
  ninjaError.set(null);
  const done = (async () => {
    try {
      const r = await fetch(ninjaApi(game), { headers: { "user-agent": AGENT, accept: "application/json" } });
      if (!r.ok) throw new Error(`poe.ninja: HTTP ${r.status}`);
      const leagues = parseBuildIndex(await r.json());
      kept.set(game, { at: Date.now(), leagues });
      if (asking?.game === game) ninjaLeagues.set(leagues);
    } catch (e) {
      if (asking?.game === game) ninjaError.set(String(e instanceof Error ? e.message : e));
    } finally {
      if (asking?.game === game) {
        ninjaLoading.set(false);
        asking = undefined;
      }
    }
  })();
  asking = { game, done };
  return done;
}
