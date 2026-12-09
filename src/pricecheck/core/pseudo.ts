// The trade site's pseudo stats an item's mods add up to, Awakened PoE Trade's rules (MIT, its filters/pseudo): total
// maximum life (life and half the strength), mana (mana and half the intelligence), elemental resistance (each
// resistance once per element it gives), all resistances (chaos too), chaos resistance, each attribute, all
// attributes, energy shield, attack and cast speed, movement speed. A total is made when a mod of it is there (life
// and mana only with their own mod); a unique's only when two of its explicit mods make it. Each is the site's stat
// by its English text ("+# total maximum Life", type pseudo). No NSH in it.
import type { ModFilter } from "./stats";

/** A mod a total is made of: its stat's English text, what its value counts for (two elements: twice). */
interface Part {
  stat: string;
  times?: number;
  /** The total is made only with it. */
  required?: boolean;
}

/** A pseudo total: its key (the words' `price.pseudo.<key>`), the site's text of it, what it is made of. */
interface Rule {
  key: string;
  pseudo: string;
  parts: Part[];
}

const RES: { stat: string; elements: number; chaos?: boolean }[] = [
  { stat: "+#% to all Elemental Resistances", elements: 3 },
  { stat: "+#% to Fire Resistance", elements: 1 },
  { stat: "+#% to Cold Resistance", elements: 1 },
  { stat: "+#% to Lightning Resistance", elements: 1 },
  { stat: "+#% to Fire and Lightning Resistances", elements: 2 },
  { stat: "+#% to Fire and Cold Resistances", elements: 2 },
  { stat: "+#% to Cold and Lightning Resistances", elements: 2 },
  { stat: "+#% to Chaos Resistance", elements: 0, chaos: true },
  { stat: "+#% to Fire and Chaos Resistances", elements: 1, chaos: true },
  { stat: "+#% to Cold and Chaos Resistances", elements: 1, chaos: true },
  { stat: "+#% to Lightning and Chaos Resistances", elements: 1, chaos: true },
];

const ATTRIBUTES: { stat: string; of: ("str" | "dex" | "int")[] }[] = [
  { stat: "+# to all Attributes", of: ["str", "dex", "int"] },
  { stat: "+# to Strength", of: ["str"] },
  { stat: "+# to Dexterity", of: ["dex"] },
  { stat: "+# to Intelligence", of: ["int"] },
  { stat: "+# to Strength and Intelligence", of: ["str", "int"] },
  { stat: "+# to Strength and Dexterity", of: ["str", "dex"] },
  { stat: "+# to Dexterity and Intelligence", of: ["dex", "int"] },
];

const attribute = (a: "str" | "dex" | "int", times = 1): Part[] => ATTRIBUTES.filter((x) => x.of.includes(a)).map((x) => ({ stat: x.stat, times }));

export const RULES: Rule[] = [
  { key: "life", pseudo: "+# total maximum Life", parts: [{ stat: "+# to maximum Life", required: true }, ...attribute("str", 0.5)] },
  { key: "mana", pseudo: "+# total maximum Mana", parts: [{ stat: "+# to maximum Mana", required: true }, ...attribute("int", 0.5)] },
  { key: "energyShield", pseudo: "+# total maximum Energy Shield", parts: [{ stat: "+# to maximum Energy Shield" }] },
  { key: "elementalResistance", pseudo: "+#% total Elemental Resistance", parts: RES.filter((r) => r.elements).map((r) => ({ stat: r.stat, times: r.elements })) },
  { key: "resistance", pseudo: "+#% total Resistance", parts: RES.map((r) => ({ stat: r.stat, times: r.elements + (r.chaos ? 1 : 0) })) },
  { key: "chaosResistance", pseudo: "+#% total to Chaos Resistance", parts: RES.filter((r) => r.chaos).map((r) => ({ stat: r.stat })) },
  { key: "strength", pseudo: "+# total to Strength", parts: attribute("str") },
  { key: "dexterity", pseudo: "+# total to Dexterity", parts: attribute("dex") },
  { key: "intelligence", pseudo: "+# total to Intelligence", parts: attribute("int") },
  { key: "allAttributes", pseudo: "+# total to all Attributes", parts: [{ stat: "+# to all Attributes" }] },
  { key: "attackSpeed", pseudo: "+#% total Attack Speed", parts: [{ stat: "#% increased Attack Speed" }] },
  { key: "castSpeed", pseudo: "+#% total Cast Speed", parts: [{ stat: "#% increased Cast Speed" }] },
  { key: "movementSpeed", pseudo: "#% increased Movement Speed", parts: [{ stat: "#% increased Movement Speed" }] },
];

/** A pseudo total of an item: its key, the site's text of it, its value, and the mods it is made of. */
export interface Total {
  key: string;
  pseudo: string;
  value: number;
  from: ModFilter[];
}

/** The totals `mods` make (a `unique`'s only of two explicit mods or more), the rules' order. */
export function totalsOf(mods: ModFilter[], unique: boolean): Total[] {
  const out: Total[] = [];
  for (const rule of RULES) {
    const from = mods.filter((m) => m.value !== null && rule.parts.some((p) => p.stat === m.stat));
    if (!from.length) continue;
    if (rule.parts.some((p) => p.required && !from.some((m) => m.stat === p.stat))) continue;
    if (unique && from.filter((m) => m.type === "explicit").length < 2) continue;
    const value = from.reduce((sum, m) => sum + m.value! * (rule.parts.find((p) => p.stat === m.stat)!.times ?? 1), 0);
    out.push({ key: rule.key, pseudo: rule.pseudo, value: Math.round(value * 10) / 10, from });
  }
  return out;
}
