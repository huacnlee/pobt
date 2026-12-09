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
//
// The mod patch's settings (at the end): which mods show in which colour and with which mark, the defaults
// (mod-defaults.ts), and finding a mod among the game's.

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

// ---- the mod patch: mods' texts in colours, with a mark, an equipment mod's prefix or suffix and tier before them
// (ext/pobt-native/src/patch/mods.rs writes them)

/** Where a mod shows: on equipment, on maps (Path of Exile 2's waystones), on Eldritch altars. */
export type ModGroup = "equip" | "map" | "altar";

export const MOD_GROUPS: ModGroup[] = ["equip", "altar", "map"];

/** A mod the player may style, as the native side lists the game's: its description's stats (`key`), its text in the
 * client's language and in English, an equipment mod's affix and how many tiers the patch tells apart. */
export interface ModUnit {
  group: ModGroup;
  key: string;
  text: string;
  en: string;
  affix: "P" | "S" | null;
  tiers: number;
  /** An equipment mod's description that maps or altars show too: the patch leaves it as the game ships it. */
  shared: boolean;
}

/** How a mod shows: its colour (`#rrggbb`) and the mark before it. */
export interface ModStyle {
  color?: string;
  mark?: string;
}

/** The player's mod patch of a game: the styles by `<group>/<stats>`, and whether equipment's mods say their prefix
 * or suffix (`P`, `S`) and their tier (`T1`) before their value. */
export interface ModConfig {
  affix: boolean;
  tier: boolean;
  mods: Record<string, ModStyle>;
}

/** The colours offered: greens for what is good for the player, reds for what is bad, the brighter the more so; then
 * a few others. */
export const PALETTE: { color: string; tone: "good" | "bad" | "other" }[] = [
  { color: "#00ff00", tone: "good" },
  { color: "#4ade80", tone: "good" },
  { color: "#a3e635", tone: "good" },
  { color: "#86efac", tone: "good" },
  { color: "#ff2020", tone: "bad" },
  { color: "#f87171", tone: "bad" },
  { color: "#fb923c", tone: "bad" },
  { color: "#fca5a5", tone: "bad" },
  { color: "#facc15", tone: "other" },
  { color: "#38bdf8", tone: "other" },
  { color: "#c084fc", tone: "other" },
  { color: "#ffffff", tone: "other" },
];

/** The marks offered: shapes of GB2312, which the Chinese clients' fonts have. */
export const MARKS = ["★", "☆", "◆", "◇", "▲", "△", "●", "○", "◎", "※", "■", "□"];

export const modId = (group: ModGroup, key: string) => `${group}/${key}`;

/** The styles `defaults` start a game's patch with, prefixes, suffixes and tiers shown. */
export function defaultConfig(game: Game, defaults: { group: ModGroup; key: string; color: string; mark?: string; games?: Game[] }[]): ModConfig {
  const mods: Record<string, ModStyle> = {};
  for (const d of defaults) {
    if (d.games && !d.games.includes(game)) continue;
    mods[modId(d.group, d.key)] = d.mark ? { color: d.color, mark: d.mark } : { color: d.color };
  }
  return { affix: true, tier: true, mods };
}

/** `config` with `id`'s style changed; an empty style removes it. */
export function withStyle(config: ModConfig, id: string, style: ModStyle | null): ModConfig {
  const mods = { ...config.mods };
  const clean: ModStyle = {};
  if (style?.color && /^#[0-9a-f]{6}$/i.test(style.color)) clean.color = style.color.toLowerCase();
  if (style?.mark) clean.mark = style.mark;
  if (clean.color || clean.mark) mods[id] = clean;
  else delete mods[id];
  return { ...config, mods };
}

/** The mods of `group` that `query` names (in their text, their English or their stats; every word), the styled
 * first. */
export function searchUnits(units: ModUnit[], group: ModGroup, query: string, config: ModConfig): ModUnit[] {
  const words = query.toLowerCase().split(/\s+/).filter(Boolean);
  const found = units.filter((u) => {
    if (u.group !== group) return false;
    const hay = `${u.text}\n${u.en}\n${u.key}`.toLowerCase();
    return words.every((w) => hay.includes(w));
  });
  const styled = (u: ModUnit) => (config.mods[modId(u.group, u.key)] ? 0 : 1);
  return found.map((u, i) => [u, i] as const).sort((a, b) => styled(a[0]) - styled(b[0]) || a[1] - b[1]).map(([u]) => u);
}

/** The tag the patch writes before an equipment mod's value in tier `tier` (`[P T1] `), as `mods.rs` does. */
export function tagOf(affix: "P" | "S", tier: number, config: Pick<ModConfig, "affix" | "tier">): string {
  if (config.affix && config.tier) return `[${affix} T${tier}] `;
  if (config.affix) return `[${affix}] `;
  return config.tier ? `[T${tier}] ` : "";
}

/** A line of a copied item without what the mod patch put before it (a mark, `[P T1] `): its text as the game ships
 * it, for whatever reads copied items. */
export function stripModPatch(line: string): string {
  let s = line;
  for (const mark of MARKS) if (s.startsWith(`${mark} `)) s = s.slice(mark.length + 1);
  return s.replace(/^\[(?:[PS] T\d+|[PS]|T\d+)\] /, "");
}
