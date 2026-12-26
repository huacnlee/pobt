// The campaign of a game as the Leveling tab knows it (src/leveling/data/<game>.json, made by
// scripts/leveling-data.mjs): its acts, each with its areas in the order a player meets them; and of Path of Exile 1,
// the gems each quest gives and each vendor sells to each class.

/** POBT's languages (trs/<language>), and English. */
export type Lang = "en" | "zh-rCN" | "zh-rTW" | "ko-KR";

/** A name in each language the data has it in; always in English. */
export type Names = { en: string } & Partial<Record<Lang, string>>;

export interface Area {
  /** One of the campaign's acts; of an area that is `gone`, the act it was in, which may be gone too. */
  act: string;
  level: number;
  town: boolean;
  /** It has a waypoint. */
  wp: boolean;
  name: Names;
  /** The same place at another moment of the story: the id its act and its facts have it by (`placeOf`). */
  of?: string;
  /** A league's mission, gone to from the world map: no area leads to it. */
  mission?: boolean;
  /** No more in the game's campaign: kept by its name, for the logs, notes and presets that have it. */
  gone?: boolean;
  /** The game's painting of it (its loading screen's name). */
  art?: string;
}

/** A gem's offer: given by `quest`'s NPC, or sold by `npc` once `quest` is done, to `classes` (none: every class);
 * `tencent` only on Tencent's realm. */
export interface Offer {
  quest: string;
  npc?: string;
  classes: string[];
  sold: boolean;
  tencent?: boolean;
}

/** An act. `way`: its areas in the order the guide goes through them, where the ways between them do not say it (which
 * branch from the town is first, what an area off the way gives for good and so is on it); `via`: an area gone back to
 * on the way from the one before to that one. */
export interface Act {
  act: string;
  about?: Names;
  areas: string[];
  missions?: string[];
  way?: string[];
  via?: Record<string, string>;
}

export interface Campaign {
  game: "poe1" | "poe2";
  /** Each act's areas in the order a player meets them, its town first; `missions` aside; `about`: what the game says
   * of the act as it is come into. */
  acts: Act[];
  areas: Record<string, Area>;
  quests?: Record<string, { act: string; name: Names }>;
  npcs?: Record<string, Names>;
  /** The offers of each gem, by its id (Metadata/Items/Gems/…, Path of Building's too). */
  gems?: Record<string, Offer[]>;
  /** Each class's first gem, and the support in the chest beside it. */
  classes?: Record<string, { start: string; chest: string }>;
}

/** `names` in `lang`, else in English. */
export const nameIn = (names: Names | undefined, lang: Lang): string => (names ? (names[lang] ?? names.en) : "");

/** The id a place is known by in its act: an area the story makes again under another id is one place with the first. */
export const placeOf = (campaign: Campaign, id: string): string => campaign.areas[id]?.of ?? id;

/** The places among `ids` (the areas a run went to). */
export const placesOf = (campaign: Campaign, ids: Iterable<string>): Set<string> => new Set([...ids].map((id) => placeOf(campaign, id)));

/** The area a new character starts in. */
export const START: Record<Campaign["game"], string> = { poe1: "1_1_1", poe2: "G1_1" };
/** The town a character reaches once the campaign is done: Karui Shores, the Ziggurat Refuge. */
export const FINISH: Record<Campaign["game"], string> = { poe1: "2_11_endgame_town", poe2: "G_Endgame_Town" };
