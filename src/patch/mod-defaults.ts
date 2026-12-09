// The mod patch's starting styles: the mods most players want to tell at a glance, by the game's own stat ids (the
// description a style is for: `<group>/<stats>`, as `ext/pobt-native/src/patch/mods.rs` keys them). Green says good
// for the player, red bad; the brighter, the more so (`PALETTE` in core.ts). A mod a game does not have is not
// listed by it, so a style of the other game's does nothing there. The player changes, adds and clears styles on the
// mod patch's page; "Defaults" puts these back.
import type { Game, ModGroup } from "./core";

export interface DefaultStyle {
  group: ModGroup;
  /** The stats of the description, by a space. */
  key: string;
  color: string;
  mark?: string;
  /** The games it is for; none: both. */
  games?: Game[];
}

/** The best green: a reward worth stopping for (the altars' Divine Orbs, the user's "神圣雨"). */
const JACKPOT = "#00ff00";
/** Green: good for the player. */
const GOOD = "#4ade80";
/** Bright red: a mod that stops many builds (reflect, no regeneration, less maximum resistances). */
const DEADLY = "#ff2020";
/** Red: a mod that hurts most builds. */
const BAD = "#f87171";
/** Orange: a mod that hurts some builds (curses, ailment avoidance). */
const AWKWARD = "#fb923c";

const both = (group: ModGroup, color: string, mark: string | undefined, keys: string[], games?: Game[]): DefaultStyle[] =>
  keys.map((key) => ({ group, key, color, mark, games }));

export const MOD_DEFAULTS: DefaultStyle[] = [
  // Equipment: what every build wants.
  ...both("equip", GOOD, undefined, [
    "base_maximum_life",
    "base_maximum_energy_shield",
    "base_fire_damage_resistance_%",
    "base_cold_damage_resistance_%",
    "base_lightning_damage_resistance_%",
    "base_chaos_damage_resistance_%",
    "base_resist_all_elements_%",
  ]),
  ...both("equip", JACKPOT, "★", ["base_movement_velocity_+%"]),

  // Maps of Path of Exile: what stops builds, then what hurts them (reflect is no map's mod any more).
  ...both(
    "map",
    DEADLY,
    "▲",
    ["map_player_no_regeneration", "map_player_cannot_recharge_energy_shield"],
    ["poe1"],
  ),
  ...both(
    "map",
    BAD,
    undefined,
    ["map_player_life_and_es_recovery_speed_+%_final", "map_monsters_cannot_be_leeched_from", "map_player_has_level_X_temporal_chains"],
    ["poe1"],
  ),
  ...both(
    "map",
    AWKWARD,
    undefined,
    [
      "map_player_has_level_X_elemental_weakness",
      "map_player_has_level_X_enfeeble",
      "map_player_has_level_X_vulnerability",
      "map_player_cannot_block",
      "map_monsters_avoid_ailments_%",
      "map_monsters_avoid_elemental_ailments_%",
      "map_monsters_are_hexproof",
    ],
    ["poe1"],
  ),

  // Waystones of Path of Exile 2.
  ...both("map", DEADLY, "▲", ["map_additional_player_maximum_resistances_%"], ["poe2"]),
  ...both(
    "map",
    BAD,
    undefined,
    ["map_player_life_and_es_recovery_speed_+%_final", "map_monster_attack_cast_and_movement_speed_+%", "map_monsters_penetrate_elemental_resistances_%"],
    ["poe2"],
  ),
  ...both(
    "map",
    AWKWARD,
    undefined,
    [
      "map_monsters_critical_strike_multiplier_+",
      "map_monsters_damage_+%",
      "map_temporal_chains_curse_zones",
      "map_elemental_weakness_curse_zones",
      "map_enfeeble_curse_zones",
      "map_player_charges_gained_+%",
    ],
    ["poe2"],
  ),

  // Eldritch altars: their best rewards (the final boss's drops; in Path of Exile also the monsters' chances, the
  // "Divine Orb rain"), then the others worth having.
  ...both("altar", JACKPOT, "★", [
    "map_boss_additional_divine_orb_to_drop",
    "map_boss_additional_exalted_orb_to_drop",
    "map_boss_additional_eldritch_exalted_orb_to_drop",
    "map_boss_additional_orb_of_annulment_to_drop",
  ]),
  ...both(
    "altar",
    JACKPOT,
    "★",
    [
      "chance_%_to_drop_additional_divine_orb",
      "chance_%_to_drop_additional_exalted_orb",
      "chance_%_to_drop_additional_eldritch_exalted_orb",
      "chance_%_to_drop_additional_orb_of_annulment",
    ],
    ["poe1"],
  ),
  ...both("altar", GOOD, undefined, ["chance_%_to_drop_additional_eldritch_chaos_orb", "chance_%_to_drop_additional_eldritch_orb_of_annulment"], ["poe1"]),
  // More items and rarer ones in the area (the altar's description in Path of Exile is of two stats).
  ...both("altar", GOOD, undefined, ["map_item_drop_rarity_+% chart_rarity_voyage_display_stat", "map_item_drop_quantity_+% chart_quantity_voyage_display_stat"], ["poe1"]),
  ...both("altar", GOOD, undefined, ["map_item_drop_rarity_+%", "map_item_drop_quantity_+%"], ["poe2"]),
  ...both("altar", GOOD, undefined, [
    "map_boss_additional_eldritch_chaos_orb_to_drop",
    "map_boss_additional_eldritch_orb_of_annulment_to_drop",
    "map_boss_additional_grand_eldritch_ember_to_drop",
    "map_boss_additional_grand_eldritch_ichor_to_drop",
    "map_boss_additional_uniques_to_drop",
    "%_chance_to_duplicate_dropped_currency",
    "%_chance_to_duplicate_dropped_divination_cards",
    "%_chance_to_duplicate_dropped_scarabs",
    "%_chance_to_duplicate_dropped_uniques",
  ]),
  // Their downsides: those that stop builds, then those that hurt most (chaos damage taken while a flask is on).
  ...both("altar", DEADLY, "▲", ["curses_reflected_to_self"], ["poe1"]),
  ...both("altar", BAD, undefined, ["chaos_damage_per_minute_while_affected_by_flask"], ["poe1"]),
];
