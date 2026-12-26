// What has a picture in Path of Exile 2's campaign (src/leveling/data/bosses-poe2.json, made by
// scripts/leveling-bosses.mjs): its bosses, with what they deal, resist and are weak to, and the items its guide names;
// and which of them a line of the guide names. No NSH in it.
import type { Campaign, Lang, Names } from "./campaign";
import type { AreaMark, Facts, Reward } from "./facts";

export type Damage = "physical" | "fire" | "cold" | "lightning" | "chaos";

export interface Boss {
  /** Its portrait on the world map: the act's number and its name there. */
  art?: string;
  /** What it deals, as the guide says; none where it does not. */
  hits?: Damage[];
  /** By the game's data. */
  resists?: Damage[];
  weak?: Damage[];
}

export interface Pictured {
  /** By their English names. */
  bosses: Record<string, Boss>;
  items: Record<string, Names>;
}

/** Something a line names, by its English name. */
export type Named = { boss: string } | { item: string };

const escape = (s: string) => s.replace(/[.*+?^${}()|[\]\\]/g, "\\$&");

/** A line cut at the bosses and the items it names, in `lang` or in English (a name the translation left): its words, and
 * each name as the line has it. */
export type Cut = string | { words: string; named: Named };
export function namedIn(campaign: Campaign, facts: Facts, pictured: Pictured, lang: Lang): (line: string) => Cut[] {
  const by = new Map<string, Named>();
  const add = (names: Names, named: Named) => {
    for (const name of [names[lang], names.en]) if (name && !by.has(name)) by.set(name, named);
  };
  for (const { areas } of campaign.acts) for (const id of areas) for (const b of facts.areas[id]?.bosses ?? []) add(b, { boss: b.en });
  for (const [en, names] of Object.entries(pictured.items)) add(names, { item: en });
  // the longest first: "Uncut Support Gem" before a name within it
  const any = new RegExp([...by.keys()].sort((a, b) => b.length - a.length).map(escape).join("|"), "g");
  return (line) => {
    const out: Cut[] = [];
    let last = 0;
    for (const m of line.matchAll(any)) {
      if (m.index > last) out.push(line.slice(last, m.index));
      out.push({ words: m[0], named: by.get(m[0])! });
      last = m.index + m[0].length;
    }
    if (last < line.length) out.push(line.slice(last));
    return out;
  };
}

/** The game's pictures of a mark (campaign-art.ts names them). */
export const MARK_ART: Partial<Record<AreaMark, string>> = {
  boss: "map/Boss",
  treasure: "map/Chest",
  passive: "reward/Book",
  gem: "reward/SkillGem",
  bonus: "reward/ConsumableBuff",
  unlock: "reward/CraftingBench",
  item: "map/Bag",
  currency: "reward/ArtificersOrb",
  gold: "reward/Gold",
  recipe: "reward/CraftingBench",
};

/** What the game draws beside a gift of these words: the passive tree's picture of a stat, the quest's of its reward. */
const GIFTS: [RegExp, string][] = [
  [/Fire Resistance/, "passive/fireresistnode"],
  [/Cold Resistance/, "passive/coldresistnode"],
  [/Lightning Resistance/, "passive/lightningresistnode"],
  [/maximum Life/i, "passive/increasedmaximumlifenode"],
  [/Maximum Mana/, "passive/maxmananode"],
  [/Spirit(?! Gem)/, "reward/SpiritDraught"],
  [/Support Gem/, "reward/SupportGem"],
  [/Charm$/, "reward/Charms"],
];

/** The game's picture of a reward. */
export const rewardArt = (r: Reward): string | undefined => GIFTS.find(([words]) => words.test(r.text.en ?? ""))?.[1] ?? MARK_ART[r.kind];

/** The item a reward is, by the name its picture is found by: without how many of it, or its level. */
export const rewardItem = (r: Reward): string | undefined => (r.kind === "item" || r.kind === "gem" || r.kind === "currency" ? (r.text.en ?? "").replace(/ x\d+$| \(?(?:Level|Tier) \d+\)?$/, "") : undefined);

/** A reward's own words, in any language, without how many of it or its level: the item's name. */
export const itemName = (words: string): string => words.replace(/ x\d+$/, "").replace(/\s*[（(][^（()）]*\d+[^（()）]*[)）]$/, "");

/** The game's pictures of a point of the world map: the act's own, else every act's. */
export const pointArt = (act: string, icon: string): string[] => (icon ? [`act/${act}${icon}`, `map/${icon}`] : []);
