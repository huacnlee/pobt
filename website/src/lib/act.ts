// The start of an act as the app's Leveling page plans it, for the home page: the app's own code and data (src/leveling).
import { readFileSync } from "node:fs";
import { join } from "node:path";
import { planAct } from "../../../src/leveling/core/act-route";
import { type Campaign, nameIn } from "../../../src/leveling/core/campaign";
import type { Facts } from "../../../src/leveling/core/facts";
import type { Language } from "./copy";

const read = <T>(file: string) => JSON.parse(readFileSync(join(process.cwd(), "../src/leveling/data", file), "utf8")) as T;

export interface Stop {
  name: string;
  level: number;
  /** What the area gives that stays with the character. */
  gives: string[];
  at: "been" | "here" | "next" | "later";
}

/** `count` areas of Path of Exile 2's Act 1, from its first, for a player who is in the `here`th of them. */
export function firstAct(language: Language, here: number, count: number): Stop[] {
  const lang = language === "en" ? "en" : "zh-rCN";
  const campaign = read<Campaign>("poe2.json");
  const facts = read<Facts>("facts-poe2.json");
  const way = planAct(campaign, facts, "1", undefined, new Set(), false).route!;
  const route = way.filter((s) => !s.town);
  // where they are too, and the town, which is on the way but not shown
  const been = new Set(way.slice(0, way.indexOf(route[here]!) + 1).map((s) => s.id));
  const plan = planAct(campaign, facts, "1", route[here]!.id, been);
  return route.slice(0, count).map((s, i) => ({
    name: nameIn(campaign.areas[s.id]!.name, lang),
    level: campaign.areas[s.id]!.level,
    gives: plan.lasting.filter((l) => l.area === s.id).map((l) => l.reward.text[lang] ?? l.reward.text.en ?? ""),
    at: i < here ? "been" : i === here ? "here" : s.id === plan.next ? "next" : "later",
  }));
}
