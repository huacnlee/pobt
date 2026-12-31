// A trade site's leagues: the one POBT buys and prices in (market-realm.ts, and Pro's searches), with no NSH in it.

/** The league a search goes to: the first a site lists that is not hardcore, solo, ruthless or Standard (the current
 * league), else the first. */
export function currentLeague(leagues: { id: string; text: string }[]): string | null {
  const plainLeague = leagues.find((l) => !/hardcore|\bhc\b|ssf|solo|ruthless|standard|专家|无情|硬核|独狼|標準|標准|标准/i.test(`${l.id} ${l.text}`));
  return (plainLeague ?? leagues[0])?.id ?? null;
}

/** A Tencent league's name in the words of another language: "S31赛季（无情专家）" as "S31 League (Ruthless Hardcore)",
 * "永久（专家）" as "Standard (Hardcore)", and a league called by its own name ("瓦尔克拉斯征服者（专家）") by `named`, its
 * name in English. A name of another form, or one `named` does not know, is kept as it is. */
export function tencentLeagueIn(
  name: string,
  w: { season: (n: string) => string; standard: string; ruthless: string; hardcore: string; named?: (chinese: string) => string | undefined },
): string {
  const m = name.match(/^(?:S(\d+)赛季|(永久)|(.+?))(?:（(无情)?(专家)?）)?$/);
  const base = m && (m[1] ? w.season(m[1]) : m[2] ? w.standard : w.named?.(m[3]!));
  if (!m || !base) return name;
  const kind = [m[4] && w.ruthless, m[5] && w.hardcore].filter(Boolean).join(" ");
  return kind ? `${base} (${kind})` : base;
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

/** The character an account plays, or why it is not known. */
export type Followed = { name: string; league: string } | { error: string };

/** The league of the character followed, as `chosenLeague` answers: one the site does not trade (a solo one) is
 * `missing`, never swapped for another; a character not known is `unknown`, and the current league stands in. */
export function followedLeague(
  leagues: { id: string; text: string }[],
  followed: Followed | undefined,
): ReturnType<typeof chosenLeague> & { character: string | null; unknown: boolean } {
  if (!followed || "error" in followed) return { ...chosenLeague(leagues, null), character: null, unknown: true };
  const id = leagues.find((l) => l.id === followed.league || l.text === followed.league)?.id ?? followed.league;
  return { ...chosenLeague(leagues, id), locked: false, character: followed.name, unknown: false };
}
