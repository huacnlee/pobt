// The currencies prices are asked in, by their ids on the trade sites, with their names and pictures (paths on the
// game's CDN, the same in both games), from the games' own base items (RePoE's base_items). No NSH in it.

export interface Currency {
  /** Its English name, which the market's names translate. */
  name: string;
  art: string;
}

const of = (name: string, art: string): Currency => ({ name, art: `image/Art/2DItems/Currency/${art}.png` });

export const CURRENCIES: Record<string, Currency> = {
  chaos: of("Chaos Orb", "CurrencyRerollRare"),
  divine: of("Divine Orb", "CurrencyModValues"),
  exalted: of("Exalted Orb", "CurrencyAddModToRare"),
  mirror: of("Mirror of Kalandra", "CurrencyDuplicate"),
  annul: of("Orb of Annulment", "AnnullOrb"),
  alch: of("Orb of Alchemy", "CurrencyUpgradeToRare"),
  alt: of("Orb of Alteration", "CurrencyRerollMagic"),
  fusing: of("Orb of Fusing", "CurrencyRerollSocketLinks"),
  jewellers: of("Jeweller's Orb", "CurrencyRerollSocketNumbers"),
  chrome: of("Chromatic Orb", "CurrencyRerollSocketColours"),
  regal: of("Regal Orb", "CurrencyUpgradeMagicToRare"),
  vaal: of("Vaal Orb", "CurrencyVaal"),
  chance: of("Orb of Chance", "CurrencyUpgradeRandomly"),
  scour: of("Orb of Scouring", "CurrencyConvertToNormal"),
  gcp: of("Gemcutter's Prism", "CurrencyGemQuality"),
  transmute: of("Orb of Transmutation", "CurrencyUpgradeToMagic"),
  aug: of("Orb of Augmentation", "CurrencyAddModToMagic"),
};
