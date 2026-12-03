// The price patch's labels, made from the market's prices (its rows: src/market), with no NSH in it
// (`bun test src/patch`): what each item is worth, as the label the game will show after its name.
//
// A label is the price in the largest unit the item is worth one of, with two decimals at most, cut rather than
// rounded (`447C`, `1.23D`, `0.05C`): poe2_price's. The game's base unit (Path of Exile 1's chaos orb, Path of Exile
// 2's exalted orb) gets none, and the other units show in it (a divine is `172C`, `416E`). A price the market took
// from another (Tencent's, from the official realm's) starts with `~`.
//
// A unique asked more for than 500 divines (or half a Mirror of Kalandra, when that is less) gets none: early in a
// league, sellers list a few at thousands of divines to move what poe.ninja shows.

export type Game = "poe1" | "poe2";

/** A price for the patch: the item's English name or its name in the game's language (Tencent's Chinese), and the
 * label. */
export interface Priced {
  en?: string;
  local?: string;
  label: string;
  /** What it is worth in the base unit (chaos orbs, Path of Exile 2's exalted orbs). */
  value: number;
}

/** A unit a label may be in: its letter and its worth in the game's base unit. */
export interface Unit {
  unit: string;
  rate: number;
}

/** What the patch reads of a market's row (src/market/core/market.ts `Row`). */
export interface MarketRow {
  name: string;
  local?: string;
  kind: "currency" | "card" | "unique" | "base";
  /** In the base unit. */
  chaos: number;
  /** Listings, for a unique. */
  depth: number;
  borrowed?: boolean;
}

/** A unique listed fewer times than this has no price worth showing (one seller asking a fortune). */
export const MIN_LISTINGS = 3;

/** `value` with `places` decimals at most, cut, and no zeros at the end. */
function cut(value: number, places: number): string {
  const f = 10 ** places;
  return (Math.floor(value * f + 1e-9) / f).toFixed(places).replace(/\.?0+$/, "");
}

/** The label of `value` (in the base unit): in the largest of `units` it is worth one of, else the smallest; down to
 * its first digit that is not zero when it is worth so little. None when it is worth nothing. */
export function label(value: number, units: Unit[]): string | null {
  if (!(value > 0)) return null;
  const usable = units.filter((u) => u.rate > 0).sort((a, b) => a.rate - b.rate);
  if (!usable.length) return null;
  const unit = [...usable].reverse().find((u) => u.rate <= value) ?? usable[0];
  const n = value / unit.rate;
  let places = 2;
  while (cut(n, places) === "0" && places < 4) places++;
  const text = cut(n, places);
  return text === "0" ? null : `${text}${unit.unit}`;
}

/** Uniques by name, the version listed most (a unique's usual one, not its relic or its six links), none priced at
 * more than `max`. */
export function uniquesOf(list: MarketRow[], units: Unit[], max = Infinity): Priced[] {
  const best = new Map<string, MarketRow>();
  for (const u of list) {
    if (u.depth < MIN_LISTINGS || u.chaos > max) continue;
    const kept = best.get(u.name);
    if (!kept || u.depth > kept.depth) best.set(u.name, u);
  }
  return [...best].flatMap(([en, u]) => {
    const l = label(u.chaos, units);
    return l ? [{ en, local: u.local, label: `${u.borrowed ? "~" : ""}${l}`, value: u.chaos }] : [];
  });
}

/** The patch's prices of a market: its items' (currency, cards, fragments… but the base unit) and its uniques'. */
export function fromRows(game: Game, rows: MarketRow[]): { items: Priced[]; uniques: Priced[] } {
  const of = (name: string) => rows.find((r) => r.name === name && !r.borrowed)?.chaos ?? rows.find((r) => r.name === name)?.chaos ?? 0;
  const divine = of("Divine Orb");
  const base = game === "poe2" ? "Exalted Orb" : "Chaos Orb";
  const chaos = game === "poe2" ? of("Chaos Orb") : 1;
  const units: Unit[] =
    game === "poe2"
      ? [{ unit: "E", rate: 1 }, ...(chaos > 1 && chaos < divine ? [{ unit: "C", rate: chaos }] : []), { unit: "D", rate: divine }]
      : [
          { unit: "C", rate: 1 },
          { unit: "D", rate: divine },
        ];
  // A unit itself shows in the base unit: a divine is so many chaos (or exalted) orbs.
  const own = new Set(["Divine Orb", "Chaos Orb"]);
  const items = rows
    .filter((r) => (r.kind === "currency" || r.kind === "card") && r.name !== base)
    .flatMap((r) => {
      const l = label(r.chaos, own.has(r.name) ? units.slice(0, 1) : units);
      return l ? [{ en: r.name, local: r.local, label: `${r.borrowed ? "~" : ""}${l}`, value: r.chaos }] : [];
    });
  const mirror = of("Mirror of Kalandra");
  const cap = Math.min(500 * divine, mirror > 0 ? mirror / 2 : Infinity);
  // A Foulborn unique is the unique with a mutated mod: the game names it as the unique, priced as the usual one.
  const uniques = uniquesOf(
    rows.filter((r) => r.kind === "unique" && !r.name.startsWith("Foulborn ")),
    units,
    cap,
  );
  return { items, uniques };
}
