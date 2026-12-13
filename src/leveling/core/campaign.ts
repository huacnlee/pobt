// The campaign of a game as the Leveling tab knows it (src/leveling/data/<game>.json, made by
// scripts/leveling-data.mjs): its acts, each with its areas in the order a player meets them; and of Path of Exile 1,
// the gems each quest gives and each vendor sells to each class.

/** POBT's languages (trs/<language>), and English. */
export type Lang = "en" | "zh-rCN" | "zh-rTW" | "ko-KR";

/** A name in each language the data has it in; always in English. */
export type Names = { en: string } & Partial<Record<Lang, string>>;

export interface Area {
  /** "1" to "10"; Path of Exile 2's "1" to "6" (1.0's 5 and 6 from poe2db, scripts/leveling-poe2-acts.mjs), and the
   * interludes' "I1" to "I3" that Tencent's client, not on 1.0 yet, still has. */
  act: string;
  level: number;
  town: boolean;
  /** It has a waypoint. */
  wp: boolean;
  name: Names;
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

export interface Campaign {
  game: "poe1" | "poe2";
  acts: { act: string; areas: string[] }[];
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

/** The area a new character starts in. */
export const START: Record<Campaign["game"], string> = { poe1: "1_1_1", poe2: "G1_1" };
/** The town a character reaches once the campaign is done: Karui Shores, the Ziggurat Refuge. */
export const FINISH: Record<Campaign["game"], string> = { poe1: "2_11_endgame_town", poe2: "G_Endgame_Town" };
