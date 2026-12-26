// The character being played, watched while the tab follows its log: its account asked for it in the background when the
// log says something may have changed (core/watch.ts `dueWhy`) or by the button, Path of Building's answer
// (`Pob.watchCharacter`, on one of its own) checked, and the worst of it said over the game once a stage. What was last
// known of each character, what was said and what was put away are kept in Storage. No account is asked by itself before
// the page has said which (`notice`).
import { computed, effect, openUrl, signal, Storage, untracked } from "nsh";
import { Pob } from "pobt/native";
import { t } from "nsh/i18n";
import { loadMarket, siteQuery, siteUrl } from "../editor/market-realm";
import { toast } from "../ui";
import type { Campaign } from "./core/campaign";
import { actOf, againstGuide, APART, APART_WEGAME, type Asked, type DamageType, dueWhy, emptyMemory, type Finding, findingsOf, type Followed, guideWork, isQuiet, type Kind, type Memory, NEVER_ASKED, outdated, type Pace, resistSearch, SAY_FOR, SAY_WITHIN, shownOf, SNOOZE, type Snapshot, SOLVED_FOR, solvedOf, standing, targetsAt, toSay, withPace } from "./core/watch";
import { levelingSettings } from "./settings";
import { facts, type GameId, now, type Watched } from "./store";

/** The build guide the checks hold a character against, given by what shows the guides. */
export interface GuideSource {
  /** The guide chosen, at the stage of a character of `level` in `act`; null when none is. Reactive. */
  followed: (level: number, act: string | undefined) => Followed | null;
  /** Shows the guide at a stage. */
  open: (stage: string) => void;
}
export const guideSource = signal<Partial<Record<GameId, GuideSource>>>({});

/** What is kept of a character. */
interface Known {
  snapshot: Snapshot | null;
  /** When the snapshot is of (ms), and the character's level and act by the log then. */
  at: number;
  of: { level: number; act: number | null };
  /** It is a build code's the player pasted, not the account's. */
  pasted: boolean;
  asked: Asked;
  paces: Pace[];
  memory: Memory;
}

const KEY = "leveling.watch";
/** The characters kept, the last asked. */
const KEEP = 6;
const nothing = (): Known => ({ snapshot: null, at: 0, of: { level: 0, act: null }, pasted: false, asked: NEVER_ASKED, paces: [], memory: emptyMemory() });

const known = signal<Record<string, Known>>({});
/** Why the last time asked gave nothing, by character: the native side's code. */
const failed = signal<Record<string, string>>({});
/** What the last look no longer found, by character, and when that was. */
const solved = signal<Record<string, { kinds: Kind[]; at: number }>>({});
/** The character asked for now. */
export const asking = signal<string | null>(null);
/** What is said over the game, in which area, and since when. */
export const saying = signal<{ key: string; kind: Kind; seed: number; at: number } | null>(null);

/** An account kept that a character is asked of (`Pob.watchAccounts`). */
interface Account {
  name: string;
  id: string;
}
/** The accounts about to be asked for a character by themselves for the first time: nothing is asked until the page has
 * said so (CheckUp.tsx `Notice`). */
export const notice = signal<{ key: string; accounts: Account[] } | null>(null);
const TOLD = "leveling.watch.told";
/** The ids of the accounts the player was told of. */
const told = signal<string[]>([]);

let loaded: Promise<void> | undefined;
let ready = false;

export function loadWatch(): Promise<void> {
  loaded ??= (async () => {
    const s = await Storage.getItem(KEY).catch(() => null);
    try {
      if (s) known.set(JSON.parse(s) as Record<string, Known>);
    } catch (e) {
      console.error("leveling: what was known of the characters could not be read", e);
    }
    const t = await Storage.getItem(TOLD).catch(() => null);
    if (t) told.set(JSON.parse(t) as string[]);
    ready = true;
  })();
  return loaded;
}

function change(key: string, by: (k: Known) => Partial<Known>) {
  const old = known()[key] ?? nothing();
  const all = { ...known(), [key]: { ...old, ...by(old) } };
  const kept = Object.entries(all).sort(([, a], [, b]) => (b.asked.at ?? 0) - (a.asked.at ?? 0)).slice(0, KEEP);
  known.set(Object.fromEntries(kept));
  void Storage.setItem(KEY, JSON.stringify(known())).catch(() => {});
}

/** The realm a log's characters are on, as the accounts name it. */
export const realmOf = (w: Watched) => (w.game === "poe2" ? (w.tencent ? "wegame" : "poe2") : w.tencent ? "tencent" : "pc");

const keyOf = (w: Watched) => (w.progress.character && w.game ? `${realmOf(w)}:${w.progress.character}` : null);

/** The player has seen the notice, or asked for the character themselves with it in view. */
export function agree() {
  const n = notice();
  if (!n) return;
  told.set([...told(), ...n.accounts.map((a) => a.id)]);
  notice.set(null);
  void Storage.setItem(TOLD, JSON.stringify(told())).catch(() => {});
}

/** Whether the accounts of `w`'s character may be asked by themselves; when not, the notice says which they are. */
function mayAsk(w: Watched, key: string): boolean {
  if (notice()?.key === key) return false;
  const accounts = JSON.parse(Pob.watchAccounts(w.game!, w.tencent, w.progress.character!)) as Account[];
  const all = accounts.every((a) => told().includes(a.id));
  notice.set(all ? null : { key, accounts });
  return all;
}

/** The stage reminders are counted by: the guide's, else the act. */
const stageOf = (followed: Followed | null, act: number | null) => followed?.stage ?? `act${act ?? ""}`;

const guideAt = (w: Watched, campaign: Campaign, level: number) => (w.game ? (guideSource()[w.game]?.followed(level, actOf(campaign, w.progress)) ?? null) : null);

/** What is known of the character, while what it says still holds (core/watch.ts `outdated`). */
function current(w: Watched, campaign: Campaign, key: string | null): Snapshot | null {
  const k = key ? known()[key] : undefined;
  if (!key || !k?.snapshot) return null;
  const fixed = k.pasted || !!failed()[key] || !levelingSettings().watch;
  return outdated(k.of, w.progress, standing(campaign, w.progress).act, fixed) ? null : k.snapshot;
}

function look(w: Watched, campaign: Campaign, key: string | null) {
  const k = key ? known()[key] : undefined;
  const progress = w.progress;
  const snapshot = current(w, campaign, key);
  const followed = guideAt(w, campaign, progress.level ?? k?.snapshot?.level ?? 1);
  const act = standing(campaign, progress).act;
  return {
    stage: stageOf(followed, act),
    goals: followed ? targetsAt(followed, Infinity) : {},
    snapshot,
    guided: snapshot ? againstGuide(snapshot, followed) : null,
    findings: findingsOf({ campaign, facts: facts()?.[campaign.game], progress, snapshot, followed, paces: k?.paces ?? [] }),
  };
}

/** The character of a log as the panel and the overlay show it. Reactive. */
export function watchOf(w: () => Watched | undefined, campaign: () => Campaign | undefined) {
  const log = computed(w);
  const key = computed(() => (log() ? keyOf(log()!) : null));
  const all = computed(() => {
    const x = log();
    const c = campaign();
    return x && c ? look(x, c, key()) : null;
  });
  const k = () => known()[key() ?? ""];
  const shown = computed(() => {
    const a = all();
    return a ? shownOf(a.findings, k()?.memory ?? emptyMemory(), a.stage, now()).map((f) => f.kind).join() : "";
  });
  return {
    key,
    known: k,
    error: () => failed()[key() ?? ""],
    /** What was solved lately. */
    solved: () => {
      const s = solved()[key() ?? ""];
      return s && now() - s.at < SOLVED_FOR ? s.kinds : [];
    },
    /** The character as it was read, while that still holds. */
    snapshot: () => all()?.snapshot ?? null,
    stage: () => all()?.stage ?? "",
    /** Its damage and the guide's stage's on it, when both are known. */
    guided: () => all()?.guided ?? null,
    /** What the guide asks for by its stage's end. */
    goals: () => all()?.goals ?? {},
    findings: () => (all()?.findings ?? []).filter((f) => shown().split(",").includes(f.kind)),
    /** Put away for the stage or for a while. */
    away: () => (all()?.findings.length ?? 0) - (shown() ? shown().split(",").length : 0),
  };
}

/** Asks for the character of `w` now; with `code`, reads that build in its place. */
export async function askNow(w: Watched, campaign: Campaign, code?: string): Promise<void> {
  await loadWatch();
  const key = keyOf(w);
  if (!key || asking()) return;
  asking.set(key);
  const at = Date.now();
  const place = standing(campaign, w.progress);
  const level = w.progress.level ?? 0;
  const followed = guideAt(w, campaign, level || 1);
  const guide = followed && guideWork(followed);
  try {
    const answer = JSON.parse(
      (await Pob.watchCharacter(JSON.stringify({ game: w.game, tencent: w.tencent, name: w.progress.character, place, guide, code }))) || '{"error":"network: no answer"}',
    ) as Snapshot | { error: string };
    if ("error" in answer) {
      const wait = /^rateLimited(?::(\d+))?/.exec(answer.error);
      failed.update((f) => ({ ...f, [key]: answer.error }));
      change(key, (k) => ({ asked: { ...k.asked, at, act: place.act, level, notBefore: wait ? at + Number(wait[1] ?? 60) * 1000 : 0 } }));
      return;
    }
    const before = known()[key]?.snapshot ? look(w, campaign, key).findings : [];
    failed.update(({ [key]: _, ...rest }) => rest);
    change(key, (k) => ({
      snapshot: answer,
      at,
      of: { level: code === undefined ? answer.level : level, act: place.act },
      pasted: code !== undefined,
      asked: { at, level: code === undefined ? answer.level : level, act: place.act, notBefore: 0 },
      paces: withPace(k.paces, answer, place.act),
    }));
    solved.update((s) => ({ ...s, [key]: { kinds: solvedOf(before, look(w, campaign, key).findings), at } }));
  } catch (e) {
    failed.update((f) => ({ ...f, [key]: `network: ${e instanceof Error ? e.message : String(e)}` }));
    change(key, (k) => ({ asked: { ...k.asked, at } }));
  } finally {
    asking.set(null);
  }
}

/** The answers that only the player can change: the account is not asked again by itself until they ask. */
const NEEDS_PLAYER = /^(login|private|shareExpired|needShare|noPob)/;

/** Follows the log shown: asks when it is time, and says the worst over the game while the overlay is open. */
export function followWatch(w: () => Watched | undefined, campaign: () => Campaign | undefined) {
  void loadWatch();
  effect(() => {
    const at = now();
    const x = w();
    const c = campaign();
    const { watch, overlay } = levelingSettings();
    if (!x || !c || !ready) return;
    untracked(() => {
      const key = keyOf(x);
      if (!key || !watch) {
        if (saying()) saying.set(null);
        return;
      }
      const k = known()[key] ?? nothing();
      const apart = realmOf(x) === "wegame" ? APART_WEGAME : APART;
      if (!asking() && !k.pasted && !NEEDS_PLAYER.test(failed()[key] ?? "") && dueWhy(c, x.progress, x.lastAt, k.asked, apart, at) && mayAsk(x, key)) void askNow(x, c);
      say(x, c, key, overlay, at);
    });
  });
}

function say(w: Watched, campaign: Campaign, key: string, overlay: boolean, at: number) {
  const area = w.progress.area;
  const quiet = isQuiet(facts()?.[campaign.game], campaign, area?.id);
  const was = saying();
  if (!overlay || !area || quiet) {
    if (was) saying.set(null);
    return;
  }
  const { findings, stage } = look(w, campaign, key);
  const memory = (known()[key] ?? nothing()).memory;
  // one an area
  if (was && was.key === key && was.seed === area.seed) {
    return;
  }
  if (was) saying.set(null);
  if (at - area.at > SAY_WITHIN) return;
  const next = toSay(findings, memory, stage, at, false);
  if (!next) return;
  saying.set({ key, kind: next.kind, seed: area.seed, at });
  change(key, (k) => ({ memory: { ...k.memory, said: { ...k.memory.said, [next.kind]: stage } } }));
}

export const dismiss = (key: string, kind: Kind, stage: string) => change(key, (k) => ({ memory: { ...k.memory, dismissed: { ...k.memory.dismissed, [kind]: stage } } }));
export const snooze = (key: string, kind: Kind) => change(key, (k) => ({ memory: { ...k.memory, snoozed: { ...k.memory.snoozed, [kind]: Date.now() + SNOOZE } } }));
export const showAgain = (key: string) => change(key, (k) => ({ memory: { ...k.memory, dismissed: {}, snoozed: {} } }));

/** Opens the trade site of the realm and league chosen in the title bar on accessories with the resistances lacking. */
export async function buyResists(game: GameId, types: DamageType[], level: number) {
  const { realm, league } = await loadMarket(game);
  if (!league) {
    toast(t("leveling.watch.noLeague"), "error");
    return;
  }
  openUrl(`${siteUrl(realm)}/search/${encodeURIComponent(league)}?q=${encodeURIComponent(siteQuery(realm, JSON.stringify(resistSearch(types, level))))}`);
}

export type { Finding };
