// The Overview's data (service/overview.lua): the build at a glance as Path of Building calculates it, and sharing it
// through POB's own Share (its Import/Export tab).
import { pob } from "../../session";
import type { WeaponSet } from "../items/data";

/** A number as POB's sidebar shows it: its label, and its value formatted by POB, in its colour codes. */
export type Stat = { stat: string; label: string; value: string; color?: string };

export type Hint =
  | { kind: "weaponSet"; set: WeaponSet; from: WeaponSet }
  | { kind: "jewelSockets"; count: number }
  | { kind: "resist"; stat: string; label: string; value: string; max: string }
  | { kind: "points"; points: string }
  | { kind: "noSupports"; skill: string };

export type GearRow = { slot: string; label: string; id: number; name: string; title?: string; base?: string; rarity: string; jewel: boolean; flask: boolean };
export type SkillRow = {
  index: number;
  name: string;
  enabled: boolean;
  main: boolean;
  fullDPS: boolean;
  supports: number;
  /** The group's first active skill gem's name and base item's id (POB's gameId), for its picture; none for a group
   * of supports only. */
  gem?: string;
  gemArt?: string;
  /** The skill that gem grants (POB's id), for its card. */
  skill?: string;
};

export type Overview = {
  mainSkill: { group: string; skill: string };
  headline: Stat[];
  defence: Stat[];
  resists: Stat[];
  gear: GearRow[];
  skills: SkillRow[];
  keystones: { id: number; name: string }[];
  hints: Hint[];
  points: string;
};

export const readOverview = () => pob<Overview>("overview.read");

export type ShareSite = { id: string; label: string };
export type ShareState = { state: "idle" | "uploading" | "done" | "failed"; site?: string; link?: string; error?: string };

/** The sites POB's Share uploads to, and the one last chosen there. */
export const shareSites = () => pob<{ sites: ShareSite[]; last: string | null }>("overview.shareSites");

/** Uploads the build to `site` with POB's Share (it publishes the build there), and waits for its link. */
export async function share(site: string): Promise<ShareState> {
  let s = await pob<ShareState>("overview.share", { id: site });
  while (s.state === "uploading") {
    await new Promise((r) => setTimeout(r, 300));
    s = await pob<ShareState>("overview.shareStatus");
  }
  return s;
}
