// The build guides loaded (guides/poe1, guides/poe2, core/builds.ts) and what the player chose of them, kept in Storage:
// each game's build and variant, the stage shown, the steps ticked, and whether the tab shows the campaign or the guide.
import { openUrl, signal, Storage } from "nsh";
import { t } from "nsh/i18n";
import { Pob } from "pobt/native";
import { chooseAppGame } from "../app-settings";
import { language, tr } from "../editor/i18n";
import { loadMarket, siteQuery, siteUrl } from "../editor/market-realm";
import { toast } from "../ui";
import { behind, type Build, gemItem, type GemNotes, type Now, type Refs, searchJson, type Terms, type Variant } from "./core/builds";
import type { GameId } from "./store";
import refsUrl from "./data/builds-ref.json?url";
import termsUrl from "../../guides/terms.json?url";
import notes1Url from "../../guides/gem-notes/poe1.json?url";
import notes2Url from "../../guides/gem-notes/poe2.json?url";
import nowUrl from "./data/now.json?url";
import tripleUrl from "../../guides/poe1/deadeye-one-arrow-three-links.json?url";
import hierophantUrl from "../../guides/poe1/hierophant-holy-flame-totem.json?url";
import juggernautUrl from "../../guides/poe1/juggernaut-boneshatter.json?url";
import necromancerUrl from "../../guides/poe1/necromancer-poison-srs.json?url";
import slayerUrl from "../../guides/poe1/slayer-cyclone-shockwave.json?url";
import iceShotUrl from "../../guides/poe2/deadeye-ice-shot.json?url";
import permafrostUrl from "../../guides/poe2/mercenary-permafrost.json?url";
import sorceressUrl from "../../guides/poe2/sorceress-frost-wall.json?url";
import shadowUrl from "../../guides/poe2/shadow-concussive-trap.json?url";
import duelistUrl from "../../guides/poe2/duelist-cyclone.json?url";

/** Every guide shipped, in the order they are listed. */
const URLS = [tripleUrl, slayerUrl, juggernautUrl, hierophantUrl, necromancerUrl, permafrostUrl, iceShotUrl, sorceressUrl, shadowUrl, duelistUrl];

export const builds = signal<Build[] | null>(null);
export const refs = signal<Refs | null>(null);
/** The game's words explained, and each gem in plain words. */
export const terms = signal<Terms | null>(null);
export const gemNotes = signal<GemNotes | null>(null);
const now = signal<Now | null>(null);
/** The game's version now, for a guide checked for an earlier one. */
export const notCheckedFor = (b: Build): string | null => (now() ? behind(b, now()!) : null);

let asked: Promise<void> | undefined;

export function loadBuilds(): Promise<void> {
  asked ??= (async () => {
    const load = (url: string) => fetch(url).then((r) => r.json());
    const [all, ref, words, poe1, poe2, patches] = await Promise.all([Promise.all(URLS.map(load)), load(refsUrl), load(termsUrl), load(notes1Url), load(notes2Url), load(nowUrl)]);
    now.set(patches as Now);
    terms.set(words as Terms);
    gemNotes.set({ poe1, poe2 } as GemNotes);
    refs.set(ref as Refs);
    builds.set(all as Build[]);
  })();
  return asked;
}

// ---- what the player chose

export interface Chosen {
  build: string | null;
  variant: Variant;
  /** The stage last shown: where the guide opens with no log to say where the player is. */
  stage: string | null;
}

interface Kept extends Record<GameId, Chosen> {
  view: "campaign" | "guide";
  /** The whole setup is open on one screen over the stage, for who knows the rest. */
  brief: boolean;
  /** The steps ticked, `<build>/<stage>/<step>`. */
  done: string[];
}

const KEY = "leveling.build";
const NONE: Chosen = { build: null, variant: "start", stage: null };
export const kept = signal<Kept>({ view: "campaign", brief: false, done: [], poe1: NONE, poe2: NONE });

let read: Promise<void> | undefined;

/** Reads what was kept, once. */
export function loadChosen(): Promise<void> {
  read ??= (async () => {
    const s = await Storage.getItem(KEY).catch(() => null);
    if (s) kept.set({ ...kept(), ...(JSON.parse(s) as Partial<Kept>) });
  })().catch((e) => console.error("leveling: the build kept could not be read", e));
  return read;
}

export function keep(change: Partial<Kept>) {
  kept.set({ ...kept(), ...change });
  void Storage.setItem(KEY, JSON.stringify(kept())).catch(() => {});
}

export const choose = (game: GameId, change: Partial<Chosen>) => keep({ [game]: { ...kept()[game], ...change } });

/** A stage asked for from elsewhere (`openStage`): shown in place of the player's own until they choose another. */
export const askedStage = signal<string | null>(null);

/** Shows stage `stageId` of guide `guideId` in the tab: the guide chosen, its game's, its page at that stage. */
export function openStage(guideId: string, stageId: string) {
  const b = builds()?.find((x) => x.id === guideId);
  if (!b?.stages.some((s) => s.id === stageId)) return;
  chooseAppGame(b.game);
  askedStage.set(stageId);
  keep({ view: "guide", [b.game]: { ...kept()[b.game], build: guideId, stage: stageId } });
}

/** The guide chosen for `game`; undefined when none is (or it ships no more). Reactive. */
export const buildOf = (game: GameId): Build | undefined => builds()?.find((b) => b.game === game && b.id === kept()[game].build);

export const stepKey = (b: Build, stage: string, step: string) => `${b.id}/${stage}/${step}`;
export const tick = (key: string, on: boolean) => keep({ done: on ? [...kept().done, key] : kept().done.filter((k) => k !== key) });
/** Unticks every step of a build: a new character. */
export const untickAll = (b: Build) => keep({ done: kept().done.filter((k) => !k.startsWith(`${b.id}/`)) });

// ---- names, and buying

/** A passive's name. One named as a support gem is (Point Blank) has the gem's name, whose mark is not the passive's. */
export const passiveName = (name: string) => tr(name).replace(/\s*[（(]辅[）)]$/, "");
/** An item's or a gem's name in the language in use, as the game writes it. Reactive. */
export function gameName(game: GameId, name: string, kind: "gem" | "unique" | "base", support = false): string {
  tr("");
  const lang = language();
  if (lang === null) return name;
  const [own] = JSON.parse(Pob.gameNames(game, lang, JSON.stringify([{ name: gemItem(game, name, support), kind }]))) as string[];
  // a support's mark after its name says what its place in a link already does, but where the name is a skill's without it
  if (support && name.endsWith(" Support")) return own || name;
  return (own || name).replace(/\s*[（(]辅[）)]$/, "").replace(/ Support$/, "");
}

/** The address of `query` on the trade site of the realm and the league chosen in the title bar; null, said to the
 * player, with no league known. */
export async function tradeUrl(game: GameId, query: object): Promise<string | null> {
  const { realm, league } = await loadMarket(game);
  if (!league) {
    toast(t("leveling.build.noLeague"), "error");
    return null;
  }
  return `${siteUrl(realm)}/search/${encodeURIComponent(league)}?q=${encodeURIComponent(siteQuery(realm, searchJson(query)))}`;
}

export async function buy(game: GameId, query: object) {
  const url = await tradeUrl(game, query);
  if (url) openUrl(url);
}
