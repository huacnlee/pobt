// Where a build's gems are got in Path of Exile 1's campaign, for its class: the first quest that gives each, and the
// first vendor that sells it (its quest done), in the acts' order.
import type { Campaign, Offer } from "./campaign";

/** A gem of the build: its id (Metadata/Items/Gems/…) and English name, as Path of Building has them. */
export interface BuildGem {
  id: string;
  name: string;
  support: boolean;
}

/** The id a gem of Path of Building's (`id`, its own key, and `gameId`, the game's) is known by in the campaign's
 * offers: the game's ("SkillGemSupportFasterAttacks" is "SupportGemFasterAttack"); a transfigured gem's own key
 * ("SkillGemFireballAltX"), which no offer has: its game's id is its base gem's, which the campaign gives. */
export const gameIdOf = (id: string, gameId?: string) => (!gameId || (/Alt[A-Z]$/.test(id) && id.startsWith(gameId)) ? id : gameId);

/** Where a gem is got: its first quest reward and first vendor for the class. Neither: not in the campaign (a
 * transfigured gem, a Vaal gem, one only dropped). */
export interface GemSource {
  gem: BuildGem;
  reward?: Offer;
  vendor?: Offer;
  /** The act it can first be had in, for sorting; Infinity when never. */
  act: number;
}

/** An offer's act. */
const actOf = (campaign: Campaign, offer: Offer) => Number(campaign.quests?.[offer.quest]?.act ?? Infinity);

/** Whether `offer` is for `className` (Path of Building's English class: "Witch") on the realm (`tencent`). */
const forClass = (offer: Offer, className: string, tencent: boolean) =>
  (offer.classes.length === 0 || offer.classes.includes(className)) && (!offer.tencent || tencent);

/** Where each of `gems` (each once) is got by a `className` on Tencent's realm or not, earliest first. */
export function gemSources(campaign: Campaign, gems: BuildGem[], className: string, tencent: boolean): GemSource[] {
  const seen = new Set<string>();
  const out: GemSource[] = [];
  for (const gem of gems) {
    if (!gem.id || seen.has(gem.id)) continue;
    seen.add(gem.id);
    const offers = (campaign.gems?.[gem.id] ?? []).filter((o) => forClass(o, className, tencent));
    const first = (sold: boolean) =>
      offers
        .filter((o) => o.sold === sold)
        .reduce<Offer | undefined>((best, o) => (!best || actOf(campaign, o) < actOf(campaign, best) ? o : best), undefined);
    const reward = first(false);
    const vendor = first(true);
    const act = Math.min(reward ? actOf(campaign, reward) : Infinity, vendor ? actOf(campaign, vendor) : Infinity);
    out.push({ gem, reward, vendor, act });
  }
  return out.sort((a, b) => a.act - b.act || Number(a.gem.support) - Number(b.gem.support) || a.gem.name.localeCompare(b.gem.name));
}
