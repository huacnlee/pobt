// A trade site's leagues: the one POBT buys and prices in (market-realm.ts, and Pro's searches), with no NSH in it.

/** The league a search goes to: the first a site lists that is not hardcore, solo, ruthless or Standard (the current
 * league), else the first. */
export function currentLeague(leagues: { id: string; text: string }[]): string | null {
  const plainLeague = leagues.find((l) => !/hardcore|\bhc\b|ssf|solo|ruthless|standard|专家|无情|硬核|独狼|標準|標准|标准/i.test(`${l.id} ${l.text}`));
  return (plainLeague ?? leagues[0])?.id ?? null;
}
