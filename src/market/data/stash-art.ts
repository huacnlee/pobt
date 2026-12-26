// Written by scripts/stash-art.mjs: the game's own pictures of its special stash tabs.
import type { ImageAsset } from "nsh";
import poe1_slot_0 from "../../../assets/stash/poe1/slot-0.webp";
import poe1_slot_tall from "../../../assets/stash/poe1/slot-tall.webp";
import poe1_icon_currency from "../../../assets/stash/poe1/icon-currency.webp";
import poe1_currency from "../../../assets/stash/poe1/currency.webp";
import poe1_icon_fragment from "../../../assets/stash/poe1/icon-fragment.webp";
import poe1_cloth from "../../../assets/stash/poe1/cloth.webp";
import poe1_fragment_1 from "../../../assets/stash/poe1/fragment-1.webp";
import poe1_fragment_3 from "../../../assets/stash/poe1/fragment-3.webp";
import poe1_fragment_5 from "../../../assets/stash/poe1/fragment-5.webp";
import poe1_icon_essence from "../../../assets/stash/poe1/icon-essence.webp";
import poe1_essence from "../../../assets/stash/poe1/essence.webp";
import poe1_icon_delirium from "../../../assets/stash/poe1/icon-delirium.webp";
import poe1_delirium from "../../../assets/stash/poe1/delirium.webp";
import poe1_icon_blight from "../../../assets/stash/poe1/icon-blight.webp";
import poe1_blight from "../../../assets/stash/poe1/blight.webp";
import poe1_icon_delve from "../../../assets/stash/poe1/icon-delve.webp";
import poe1_delve from "../../../assets/stash/poe1/delve.webp";
import poe1_icon_catalyst from "../../../assets/stash/poe1/icon-catalyst.webp";
import poe1_catalyst from "../../../assets/stash/poe1/catalyst.webp";
import poe2_slot_0 from "../../../assets/stash/poe2/slot-0.webp";
import poe2_slot_1 from "../../../assets/stash/poe2/slot-1.webp";
import poe2_slot_2 from "../../../assets/stash/poe2/slot-2.webp";
import poe2_slot_3 from "../../../assets/stash/poe2/slot-3.webp";
import poe2_slot_tall from "../../../assets/stash/poe2/slot-tall.webp";
import poe2_icon_currency from "../../../assets/stash/poe2/icon-currency.webp";
import poe2_currency from "../../../assets/stash/poe2/currency.webp";
import poe2_icon_essence from "../../../assets/stash/poe2/icon-essence.webp";
import poe2_essence from "../../../assets/stash/poe2/essence.webp";
import poe2_icon_socketable from "../../../assets/stash/poe2/icon-socketable.webp";
import poe2_socketable_0 from "../../../assets/stash/poe2/socketable-0.webp";
import poe2_socketable_1 from "../../../assets/stash/poe2/socketable-1.webp";
import poe2_socketable_2 from "../../../assets/stash/poe2/socketable-2.webp";
import poe2_socketable_3 from "../../../assets/stash/poe2/socketable-3.webp";
import poe2_socketable_4 from "../../../assets/stash/poe2/socketable-4.webp";
import poe2_icon_socketable_0 from "../../../assets/stash/poe2/icon-socketable-0.webp";
import poe2_icon_socketable_1 from "../../../assets/stash/poe2/icon-socketable-1.webp";
import poe2_icon_socketable_2 from "../../../assets/stash/poe2/icon-socketable-2.webp";
import poe2_icon_socketable_3 from "../../../assets/stash/poe2/icon-socketable-3.webp";
import poe2_icon_socketable_4 from "../../../assets/stash/poe2/icon-socketable-4.webp";
import poe2_icon_ritual from "../../../assets/stash/poe2/icon-ritual.webp";
import poe2_ritual from "../../../assets/stash/poe2/ritual.webp";
import poe2_icon_breach from "../../../assets/stash/poe2/icon-breach.webp";
import poe2_breach from "../../../assets/stash/poe2/breach.webp";
import poe2_icon_delirium from "../../../assets/stash/poe2/icon-delirium.webp";
import poe2_delirium from "../../../assets/stash/poe2/delirium.webp";
import poe2_icon_abyss from "../../../assets/stash/poe2/icon-abyss.webp";
import poe2_abyss from "../../../assets/stash/poe2/abyss.webp";
import poe2_icon_expedition from "../../../assets/stash/poe2/icon-expedition.webp";
import poe2_expedition from "../../../assets/stash/poe2/expedition.webp";
import poe2_icon_fragment from "../../../assets/stash/poe2/icon-fragment.webp";
import poe2_fragment from "../../../assets/stash/poe2/fragment.webp";

export interface StashTabArt {
  icon: ImageAsset;
  /** The background of each page; one alone is every page's. */
  pages: ImageAsset[];
  /** The pages' icons, where the game has them. */
  icons?: ImageAsset[];
}

/** The side of a tab's background, in the units its slots stand in (core/stash.ts). */
export const STASH_SIDE = 936;

/** Of each game: a slot's frame by its style (StashSlot.f; one alone is every style's), that of a slot taller than
 * wide, and each tab's. */
export const STASH_ART: Record<"poe1" | "poe2", { slots: ImageAsset[]; tall: ImageAsset; tabs: Record<string, StashTabArt> }> = {
  poe1: {
    slots: [poe1_slot_0],
    tall: poe1_slot_tall,
    tabs: {
      currency: { icon: poe1_icon_currency, pages: [poe1_currency] },
      fragment: { icon: poe1_icon_fragment, pages: [poe1_cloth, poe1_fragment_1, poe1_cloth, poe1_fragment_3, poe1_cloth, poe1_fragment_5] },
      essence: { icon: poe1_icon_essence, pages: [poe1_essence] },
      delirium: { icon: poe1_icon_delirium, pages: [poe1_delirium] },
      blight: { icon: poe1_icon_blight, pages: [poe1_blight] },
      delve: { icon: poe1_icon_delve, pages: [poe1_delve] },
      catalyst: { icon: poe1_icon_catalyst, pages: [poe1_catalyst] },
    },
  },
  poe2: {
    slots: [poe2_slot_0, poe2_slot_1, poe2_slot_2, poe2_slot_3],
    tall: poe2_slot_tall,
    tabs: {
      currency: { icon: poe2_icon_currency, pages: [poe2_currency] },
      essence: { icon: poe2_icon_essence, pages: [poe2_essence] },
      socketable: { icon: poe2_icon_socketable, pages: [poe2_socketable_0, poe2_socketable_1, poe2_socketable_2, poe2_socketable_3, poe2_socketable_4], icons: [poe2_icon_socketable_0, poe2_icon_socketable_1, poe2_icon_socketable_2, poe2_icon_socketable_3, poe2_icon_socketable_4] },
      ritual: { icon: poe2_icon_ritual, pages: [poe2_ritual] },
      breach: { icon: poe2_icon_breach, pages: [poe2_breach] },
      delirium: { icon: poe2_icon_delirium, pages: [poe2_delirium] },
      abyss: { icon: poe2_icon_abyss, pages: [poe2_abyss] },
      expedition: { icon: poe2_icon_expedition, pages: [poe2_expedition] },
      fragment: { icon: poe2_icon_fragment, pages: [poe2_fragment] },
    },
  },
};
