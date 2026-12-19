// A trade site's leagues: the one POBT buys and prices in (market-realm.ts, and Pro's searches), with no NSH in it.

/** The league a search goes to: the first a site lists that is not hardcore, solo, ruthless or Standard (the current
 * league), else the first. */
export function currentLeague(leagues: { id: string; text: string }[]): string | null {
  const plainLeague = leagues.find((l) => !/hardcore|\bhc\b|ssf|solo|ruthless|standard|专家|无情|硬核|独狼|標準|標准|标准/i.test(`${l.id} ${l.text}`));
  return (plainLeague ?? leagues[0])?.id ?? null;
}

/** The league a market searches in: the one the player locked to when its site still lists it, else (none locked)
 * the current one. A locked league the site no longer lists (its league has ended) is `missing` and searched in
 * nowhere, never silently swapped for the current one; a site that listed nothing (not reached) keeps the lock. */
export function chosenLeague(
  leagues: { id: string; text: string }[],
  locked: string | null | undefined,
): { league: string | null; locked: boolean; missing: string | null } {
  if (!locked) return { league: currentLeague(leagues), locked: false, missing: null };
  if (leagues.length && !leagues.some((l) => l.id === locked)) return { league: null, locked: true, missing: locked };
  return { league: locked, locked: true, missing: null };
}
