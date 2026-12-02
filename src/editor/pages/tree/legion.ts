// The timeless jewel tool's data (service/timeless.lua; POB keeps the jewels' passives as `tree.legion`): what
// Path of Building answers, and the trade sites' leagues. PoE1 only: PoE2's Path of Building has no such data.
import { pob } from "../../session";
import { type League, leagueList, realmsOf } from "../../market-realm";

export type Choice = { id: number; label: string };

/** A node the search can look for, as POB's "Search for Node" lists it. */
export type Mod = { id: string; name: string; lines: string[]; total?: boolean; two?: boolean };

/** A jewel socket: POB's label (nearest keystone and node id), whether the build has it, where it is on the tree. */
export type Socket = { id: number; label: string; keystone: string; allocated: boolean; x: number; y: number };

export type Options = {
  type: number;
  types: Choice[];
  conquerors: Choice[];
  devotions: Choice[];
  devotion: boolean;
  sockets: Socket[];
  mods: Mod[];
  seed: { min: number; max: number; step: number };
  fallbackModes: string[];
  tradeTypes: string[];
  realms: string[];
  /** The build's own last choices in POB's window. */
  saved: {
    conqueror: number;
    socket: number;
    devotion1: number;
    devotion2: number;
    searchList: string;
    searchListFallback: string;
    filter: boolean;
    distance: number;
    fallbackMode: number;
    tradeType: number;
    realm: number;
  };
};

/** The jewel chosen: type, conqueror, socket, devotion modifiers (Militant Faith), seed. */
export type Jewel = { type: number; conqueror: number; socket: number; devotion1: number; devotion2: number; seed?: number };

export type PreviewNode = { id: number; name: string; kind: "keystone" | "notable" | "small"; allocated: boolean; becomes?: string; lines: string[]; changed: boolean };

export type Preview = {
  seed: number;
  socket: { id: number; label: string; allocated: boolean };
  item: string;
  name: string;
  nodes: PreviewNode[];
  counts: { line: string; count: number; allocated: number }[];
  /** POB's comparison, as its tooltips word it ("^7Equipping this item in … will give you:"). */
  changes: string[];
};

/** A node of the search list: its primary and secondary weight and its minimum ("required": it must be there). */
export type Row = { id: string; w1: number; w2: number; min: number | "required" };

export type Step = { job: number; done: number; total: number; socket?: string; finished: boolean; count: number; seconds: number };

export type Result = {
  index: number;
  seed: number;
  total: number;
  socket: number;
  socketLabel: string;
  nodes: { id: string; name: string; order: number; targets: string[] }[];
};

export type Trade = { url: string; start: number; finish: number };

export const options = (type?: number) => pob<Options>("timeless.options", type ? { type } : {});

/** POB's search list text ("id, w1, w2, min" a line) as rows. */
export function parseRows(text: string): Row[] {
  return text
    .split(/\r?\n/)
    .map((line) => line.split(/[,\s]+/).filter(Boolean))
    .filter((p) => p.length > 1)
    .map((p) => ({
      id: p[0],
      w1: Number(p[1]) || 0,
      w2: Number(p[2]) || 0,
      min: p[3] === "required" ? "required" : Number(p[3]) || 0,
    }));
}

/** Where a timeless jewel is searched for: a PoE1 trade site, by the market's realm ids (market-realm.ts). The official
 * site's search is POB's own (its realms PC, Sony, Xbox as POB lists them); another site's takes POB's query as `?q=`. */
export type Site = "pc" | "tencent" | "garena" | "kakao";

/** A trade site's host, as service/timeless.lua takes it. */
export const hostOf = (site: Site) => realmsOf("poe1").find((r) => r.id === site)!.host;

/** The PC leagues a trade site lists. */
export const leagues = (site: Site): Promise<League[]> => leagueList(realmsOf("poe1").find((r) => r.id === site)!);
