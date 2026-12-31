// The sidebar's lines (service.lua `sidebar`: Path of Building's own stat list, in its order) read into groups: each
// stat with its name, its value as POB writes it, and the number in it, for the difference a change makes. POB gives no
// groups, only its English labels, so a label's words say which it is of; one no rule knows is a skill of Full DPS (POB
// lists those by name) or goes with the others.
import { colorRuns, plain } from "../ColoredText";
import type { SidebarLine } from "../session";

export const GROUPS = ["offence", "full", "skill", "defence", "resist", "resources", "attributes", "other"] as const;
export type GroupId = (typeof GROUPS)[number];

export type StatRow = {
  /** The same in every calculation: its English label, after "Minion" for a minion's, a second of its name numbered. */
  key: string;
  /** Its English label, no colon. */
  label: string;
  line: SidebarLine;
  /** Its place in POB's list, which POB's breakdown of it goes by. */
  index: number;
  group: GroupId;
  minion: boolean;
  /** The colour POB gives its label, when not white. */
  cue?: string;
  value?: number;
  percent: boolean;
  /** Lines POB writes under it (a skill's part, where it comes from). */
  notes: string[];
};

const RULES: [RegExp, GroupId][] = [
  [/^Full (Dot )?DPS$/, "full"],
  [/Enemy Life/, "offence"],
  [/^(Strength|Dexterity|Intelligence|Omniscience|Devotion|Tribute)\b/, "attributes"],
  [/Resistance$|Res\. Over Max$/, "resist"],
  [/\bCost\b/, "skill"],
  [/Effective Hit Pool|Max Hit$|Hit Taken|Evade|Evasion|Armour|Damage Reduction|Block|Dodge|Suppression|Deflect|^Guard/, "defence"],
  [/Movement Speed|Item Quantity|Item Rarity|Presence/, "other"],
  [/\bDPS\b|Damage|Dmg|\bHit\b(?!.*(Leech|Gain))|Crit|Attack Rate|Cast Rate|Trigger Rate|Firing|Reload|Cast Time|Channel Time|Throw|Placement|Accuracy|Explode|Minion Limit|Decay/, "offence"],
  [/Life|Mana|Energy Shield|\bES\b|Ward|Spirit|Rage|Degen|Recovery|Nightguard/, "resources"],
  [/Cooldown|Seal|AoE|Attachment|Activations|Duration|Soul|Trauma|Proj|Count|Effect Mod|Multiplier|Stored Uses|Charge/, "skill"],
];

/** The number in a value as POB writes it ("1,234.5", "+75%", "12.3K"), whichever separators it is set to; undefined
 * without one. */
export function numberOf(text: string): { value: number; percent: boolean } | undefined {
  const m = /([+-]?)(\d[\d.,' ]*)\s*([KMB])?(%)?/.exec(text);
  if (!m) return undefined;
  const digits = m[2]!.replace(/[' ]/g, "").replace(/[.,]$/, "");
  // the last separator is the decimal one, unless three digits follow it (thousands)
  const last = Math.max(digits.lastIndexOf("."), digits.lastIndexOf(","));
  const tail = digits.length - last - 1;
  const decimal = last > 0 && (tail !== 3 || digits.slice(0, last) === "0") && digits.indexOf(digits[last]!) === last;
  const n = decimal ? Number(`${digits.slice(0, last).replace(/[.,]/g, "")}.${digits.slice(last + 1)}`) : Number(digits.replace(/[.,]/g, ""));
  if (!Number.isFinite(n)) return undefined;
  const unit = m[3] === "B" ? 1e9 : m[3] === "M" ? 1e6 : m[3] === "K" ? 1e3 : 1;
  return { value: (m[1] === "-" ? -1 : 1) * n * unit, percent: !!m[4] };
}

/** POB's lines as stats in groups, and the messages it writes over them (a skill that cannot be used, say). */
export function readLines(lines: SidebarLine[]): { rows: StatRow[]; messages: string[] } {
  const rows: StatRow[] = [];
  const messages: string[] = [];
  const seen = new Map<string, number>();
  let minion = false;
  let full = false;
  lines.forEach((line, index) => {
    const left = plain(line.left ?? "").trim();
    const right = plain(line.right ?? "").trim();
    if (!left && !right) return;
    if (!right) {
      if (/^Minion:?$/.test(left)) minion = true;
      else if (/^Player:?$/.test(left)) minion = false;
      else if (line.center && rows.length && full) rows.at(-1)!.notes.push(line.left!);
      else messages.push(line.left!);
      return;
    }
    const label = left.replace(/\s*[:：]$/, "");
    const rule = RULES.find(([re]) => re.test(label));
    // after Full DPS come the skills it is made of, named as the user has them
    const cue = colorRuns(line.left ?? "").find((r) => r.text.trim())?.color;
    const coloured = cue && cue !== "#FFFFFF" ? cue : undefined;
    const group = full && label !== "Full Dot DPS" ? "full" : (rule?.[1] ?? "other");
    if (label === "Full DPS") full = true;
    const base = `${minion ? "Minion " : ""}${label}`;
    const n = (seen.get(base) ?? 0) + 1;
    seen.set(base, n);
    const number = numberOf(right);
    rows.push({ key: n > 1 ? `${base} ${n}` : base, label, line, index, group, minion, cue: coloured, value: number?.value, percent: !!number?.percent, notes: [] });
  });
  return { rows, messages };
}

/** What gets better as it falls. */
const LESS = /\bCost\b|Required$|Degen$|Hit Taken$|Cooldown$|\bTime\b|Seal Gain Frequency|^Soul Gain Prevent/;

export type Delta = { text: string; good: boolean };

/** How far a stat went from `before`, signed, and whether for the better; undefined when it did not. */
export function deltaOf(row: StatRow, before: number | undefined): Delta | undefined {
  if (row.value === undefined || before === undefined) return undefined;
  const d = row.value - before;
  if (Math.abs(d) < 0.005) return undefined;
  const size = Math.abs(d);
  const short =
    size >= 1e6
      ? `${(size / 1e6).toFixed(2).replace(/\.?0+$/, "")}M`
      : String(size >= 100 ? Math.round(size) : Number(size.toFixed(size >= 10 ? 1 : 2))).replace(/\B(?=(\d{3})+(?!\d))/g, size >= 1000 ? "," : "");
  return { text: `${d > 0 ? "+" : "−"}${short}${row.percent ? "%" : ""}`, good: LESS.test(row.label) ? d < 0 : d > 0 };
}
