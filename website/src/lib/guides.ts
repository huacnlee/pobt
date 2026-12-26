// The build guides as the site's pages take them: read from guides/ (a file added there is a page more) and the
// app's own data (src/leveling), with the game's words of the page's language and the links to buy. What a page shows of a stage is
// the app's own code (src/leveling/core/guide-page.ts).
import { readdirSync, readFileSync } from "node:fs";
import { join } from "node:path";
import { deflateSync } from "node:zlib";
import { baseSearch, behind, type Build, type GameRef, type Gear, gearSearch, type GemNotes, gemOffers, gemSearch, type NamedRef, type Now, piecesOf, type Refs, saysLevels, searchJson, type Slot, type Stage, type Terms, uniqueSearch, type Variant, type Words, wordsIn } from "../../../src/leveling/core/builds";
import { giverOf } from "../../../src/leveling/core/planner-file";
import { type Campaign, nameIn } from "../../../src/leveling/core/campaign";
import { type BoardCell, linksText, merchantSearch, MOST, onTheWay, pobXml, sheetOf, statLines, treePart } from "../../../src/leveling/core/guide-page";
import type { Language } from "./copy";
import { guideCopy } from "./guide-copy";
import type { RealmId } from "./leagues";
import { picture } from "./pictures";
import type { TencentWords } from "./trade";

/** The app's Leveling folder; another one's for a test of many guides. */
const ROOT = process.env.LEVELING_DIR ?? join(process.cwd(), "../src/leveling");
/** The guides themselves and the words written for them (guides/). */
const GUIDES = process.env.GUIDES_DIR ?? join(process.cwd(), "../guides");
const json = <T>(file: string, from = ROOT) => JSON.parse(readFileSync(join(from, file), "utf8")) as T;

interface GameWords {
  gems: Record<string, { name: string; text: string | null }>;
  passives: Record<string, { name: string; stats: (string | null)[] }>;
  uniques: Record<string, string>;
  bases: Record<string, string>;
  /** The uniques' stats, and what the passives on the way give. */
  lines: Record<string, string | null>;
  /** What finds a stat in a vendor's window, in each of the game's clients. */
  merchant: Record<string, { en: string; cn: string }>;
  tencent: Omit<TencentWords, "uniques">;
  /** The names in Traditional Chinese, those the dictionary has. */
  tw: Record<"gems" | "passives" | "uniques" | "bases", Record<string, string>>;
}
type AllWords = Record<"poe1" | "poe2", GameWords> & { classes: Record<string, string> };

const refs = json<Refs>("data/builds-ref.json");
const words = json<AllWords>("data/builds-words.json");
const terms = json<Terms>("terms.json", GUIDES);
const notes = { poe1: json("gem-notes/poe1.json", GUIDES), poe2: json("gem-notes/poe2.json", GUIDES) } as GemNotes;
const now = json<Now>("data/now.json");
const campaigns = { poe1: json<Campaign>("data/poe1.json"), poe2: json<Campaign>("data/poe2.json") };

/** Every guide, the first game's first, by class and name. */
export const guides: Build[] = ["poe1", "poe2"]
  .flatMap((game) => readdirSync(join(GUIDES, game)).map((f) => json<Build>(`${game}/${f}`, GUIDES)))
  .sort((a, b) => a.game.localeCompare(b.game) || a.class.localeCompare(b.class) || a.id.localeCompare(b.id));

export const LANGUAGES: Language[] = ["en", "zh-CN"];
const base = import.meta.env.BASE_URL;
export const homePath = (l: Language) => (l === "en" ? base : `${base}zh-CN/`);
export const indexPath = (l: Language) => `${homePath(l)}guides/`;
export const guidePath = (l: Language, id: string) => `${indexPath(l)}${id}/`;

const escape = (s: string) => s.replace(/&/g, "&amp;").replace(/</g, "&lt;").replace(/>/g, "&gt;").replace(/"/g, "&quot;");

const UNCUT = { skill: "Uncut Skill Gem", support: "Uncut Support Gem", spirit: "Uncut Spirit Gem" };

/** What a name's card says (scripts/guide.ts shows it): in the page once, by the name's `data-ref`. */
export interface Card {
  kind: NamedRef["kind"] | "gear";
  title: string;
  /** What it is, in a few words. */
  what: string;
  /** What it does, a line each. */
  text: string[];
  /** What to have to make it or use it, read before all else; `more` small after it, `picture` before it. */
  need?: { text: string; more?: string; picture?: string };
  /** Where it is had, or what to use until then. */
  how: string[];
  /** A unique's stats. */
  mods?: string[];
  /** What finds such an item in a vendor's window. */
  merchant?: { en: string; cn: string };
  /** Its name in each of the game's clients; none: not a name of the game's. */
  names?: { en: string; cn: string; tw?: string };
  /** The official trade site's search for it; none: not traded. */
  search?: string;
  picture?: string;
}

interface GearShown {
  gear: Gear;
  stage: Stage;
  /** Of one place on the board: the item shown there, and whether the guide names it. */
  at?: Slot;
  item?: BoardCell["item"];
  named?: boolean;
}
/** The trade site's category of a place, where gear for several is searched for one at a time. */
const CATEGORY: Partial<Record<Slot, string>> = { helmet: "armour.helmet", body: "armour.chest", gloves: "armour.gloves", boots: "armour.boots", ring: "accessory.ring", amulet: "accessory.amulet", belt: "accessory.belt" };

/** A guide in one language: its words, names, links and sources. */
export class Guide {
  readonly refs: GameRef;
  readonly campaign: Campaign;
  readonly realm: RealmId;
  readonly tencent: TencentWords;
  private readonly own: GameWords;

  constructor(
    readonly b: Build,
    readonly language: Language,
  ) {
    this.refs = refs[b.game];
    this.campaign = campaigns[b.game];
    this.own = words[b.game];
    this.realm = language === "en" ? "official" : "tencent";
    this.tencent = { ...this.own.tencent, uniques: this.own.uniques };
  }

  get t() {
    return guideCopy[this.language];
  }
  private get lang() {
    return this.language === "en" ? ("en" as const) : ("zh-rCN" as const);
  }
  /** The game's version now, when the guide was checked for an earlier one. */
  get behind() {
    return behind(this.b, now);
  }
  private line = (en: string): string => {
    if (this.language === "en") return en;
    const own = this.own.lines[en];
    if (!own) throw new Error(`no Chinese for "${en}": add it to trs/zh-rCN`);
    return own;
  };
  /** What the chapter's passives give beside those it names. */
  way = (ids: number[]) => onTheWay(this.refs.routes[this.b.id]!, ids).map((w) => ({ count: w.count, name: w.name && this.line(w.name), stats: w.stats.map(this.line) }));
  /** The vendor's search for the stats of all of `gear`; none: it asks for none. */
  merchant = (gear: Gear[]) => {
    const parts = gear.flatMap((x) => x.search?.stats ?? []).map((k) => this.own.merchant[k]!);
    if (!parts.length) return undefined;
    const own = { en: merchantSearch(parts.map((p) => p.en)), cn: merchantSearch(parts.map((p) => p.cn)) };
    // more stats than the box takes, as a whole chapter may ask for: each piece has its own
    return own.en.length <= MOST && own.cn.length <= MOST ? own : undefined;
  };
  words = (w: Words) => wordsIn(w, this.lang);
  cls = (name: string) => (this.language === "en" ? name : (words.classes[name] ?? name));
  gem = (name: string) => (this.language === "en" ? name : this.own.gems[name]!.name);
  passive = (name: string) => (this.language === "en" ? name : this.own.passives[name]!.name);
  item = (name: string) => (this.language === "en" ? name : (this.own.uniques[name] ?? this.own.bases[name]!));
  area = (id: string) => nameIn(this.campaign.areas[id]!.name, this.lang);
  term = (key: string) => this.words(terms[key]!.name);
  termText = (key: string) => this.words(terms[key]!.text);
  gemNote = (name: string) => this.words(notes[this.b.game][name]!);
  /** A passive's stats; one the dictionary has no Chinese for stays as the game words it in English. */
  stats = (name: string) => statLines(this.refs.passives[name]!.stats, this.language === "en" ? [] : this.own.passives[name]!.stats);

  name = (r: NamedRef): string => {
    if (r.kind === "gem") return this.gem(r.name);
    if (r.kind === "passive") return this.passive(r.name);
    if (r.kind === "area") return this.area(r.name);
    if (r.kind === "term") return this.term(r.name);
    return this.item(r.name);
  };

  /** A text without its marks. */
  plain = (w: Words) => this.plainText(this.words(w));
  plainText = (text: string) => piecesOf(text).map((p) => (typeof p === "string" ? p : this.name(p))).join("");

  /** A named thing's picture, by the kind of thing; null without the game's pictures, and for a word or an area. */
  picture(r: { kind: Card["kind"]; name: string }) {
    if (r.kind === "gem") return picture(this.b.game, "gems", r.name);
    if (r.kind === "passive") return picture(this.b.game, "passives", r.name);
    if (r.kind === "unique" || r.kind === "base") return picture(this.b.game, "items", r.name);
    return null;
  }

  /** A named thing in a line: its picture and its name, with its card behind it (`data-ref`). Every name of the pages is
   * made here; `big`: over its name, `bare`: its picture only. */
  chip = (r: NamedRef, look: "" | "big" | "bare" = ""): string => {
    const name = escape(this.name(r));
    if (r.kind === "area") return `<b class="area">${name}</b>`;
    const gem = r.kind === "gem" ? this.refs.gems[r.name]! : null;
    const p = this.picture(r);
    this.cards.set(`${r.kind}:${r.name}`, r);
    const mark = r.kind === "term" ? "" : p ? `<img src="${p.src}" width="${p.w}" height="${p.h}" alt="" loading="lazy" decoding="async">` : '<i class="mark" aria-hidden="true"></i>';
    return `<span class="n ${r.kind}${gem ? ` ${gem.color}${gem.support ? " support" : ""}` : ""}${look && ` ${look}`}" data-ref="${escape(`${r.kind}:${r.name}`)}">${mark}<span class="name">${name}</span></span>`;
  };
  /** Gear a stage asks for by its stats, which has no name of its own: the place it is for, as a name is shown. */
  gearChip = (x: Gear, s: Stage, look: "" | "big" | "bare" = ""): string => {
    const key = `gear:${s.id}/${s.gear.indexOf(x)}`;
    const item = this.gearItem(x, s);
    const p = item && this.picture(item);
    this.cards.set(key, { gear: x, stage: s });
    return `<span class="n gear${look && ` ${look}`}" data-ref="${key}">${p ? `<img src="${p.src}" width="${p.w}" height="${p.h}" alt="" loading="lazy" decoding="async">` : '<i class="mark" aria-hidden="true"></i>'}<span class="name">${escape(this.words(x.slot))}</span></span>`;
  };
  /** The item whose picture stands for a place. */
  private gearItem(x: Gear, s: Stage): NamedRef | null {
    const places = sheetOf(this.b, this.refs, s, x.only ?? "start").flat();
    const item = x.at.map((at) => places.find((p) => p.at === at)?.item).find((i) => i);
    return item ? { kind: item.unique ? "unique" : "base", name: item.name } : null;
  }

  private readonly cards = new Map<string, NamedRef | GearShown>();
  /** The cards of every name shown so far: ask for them when the page is written. */
  cardsShown = (): Record<string, Card> => Object.fromEntries([...this.cards].map(([key, r]) => [key, "gear" in r ? this.gearCard(r) : this.card(r)]));

  /** A place of the equipment board: its card's key, its picture, and how rare the item is. */
  gearCell = (c: BoardCell, s: Stage) => {
    const x = c.gear!;
    const named = !!c.item && !![...(x.uniques ?? []), ...(x.bases ?? [])].includes(c.item.name);
    const key = `gear:${s.id}/${s.gear.indexOf(x)}/${c.at}${named ? `/${c.item!.name}` : ""}`;
    const cell = { gear: x, stage: s, at: c.at, item: c.item, named };
    this.cards.set(key, cell);
    const { title, search } = this.gearCard(cell);
    const kind = c.item?.unique ? ("unique" as const) : ("base" as const);
    return { key, title, searched: !!search, picture: c.item && this.picture({ kind, name: c.item.name }), look: c.item?.unique ? "unique" : x.search ? "rare" : "plain" };
  };

  /** When a chapter is: its levels, or what its author says in place of them, in its name or beside it. */
  when(s: Stage): string {
    return s.when ? this.words(s.when) : saysLevels(s) ? this.t.levels(s.from, s.to) : this.words(s.name);
  }

  private gearCard({ gear: x, stage: s, at, item, named }: GearShown): Card {
    const { t } = this;
    const shown = item ?? null;
    const first = this.gearItem(x, s);
    const picture = shown ? this.picture({ kind: shown.unique ? "unique" : "base", name: shown.name }) : first && this.picture(first);
    const own = named && shown ? this.card({ kind: shown.unique ? "unique" : "base", name: shown.name }) : null;
    const wanted = x.search && searchJson(gearSearch(this.refs, { ...x.search, category: (at && CATEGORY[at]) ?? x.search.category }, s.acts.length ? s.to : null));
    // a base for each level it is worn from, where one place has several one after the other
    const bases = (x.bases ?? []).filter((n) => !at || this.refs.bases[n]!.at === at);
    const steps = bases.length > 1 && new Set(bases.map((n) => this.refs.bases[n]!.level)).size === bases.length ? bases : [];
    return {
      kind: shown?.unique ? "unique" : "gear",
      title: own?.title ?? (at ? t.slot[at] : this.words(x.slot)),
      what: own?.what ?? this.when(s),
      text: [this.plain(x.want), ...(x.why ? [this.plain(x.why)] : [])],
      how: [...(steps.length ? [t.byLevel(steps.map((n) => [this.refs.bases[n]!.level, this.item(n)]))] : []), ...(x.when ? [`${t.change} ${this.plain(x.when)}`] : []), ...(x.instead ? [`${t.instead} ${this.plain(x.instead)}`] : []), ...(at && shown && !named ? [t.example] : [])],
      names: own?.names,
      mods: own?.mods,
      merchant: shown?.unique ? undefined : this.merchant([x]),
      // a named base is found by the stats wanted of it, a unique by its name
      search: shown?.unique ? own?.search : (wanted ?? own?.search),
      picture: picture?.src,
    };
  }

  private card(r: NamedRef): Card {
    const { t, own } = this;
    const { kind, name } = r;
    const list = ({ gem: "gems", passive: "passives", unique: "uniques", base: "bases" } as Record<string, keyof GameWords["tw"]>)[kind];
    const cn = kind === "gem" ? own.gems[name]!.name : kind === "passive" ? own.passives[name]!.name : (own.uniques[name] ?? own.bases[name]);
    const out = { kind, title: this.name(r), ...(list && { names: { en: name, cn: cn!, tw: own.tw[list][name] } }), picture: this.picture(r)?.src };
    if (kind === "gem") {
      const g = this.refs.gems[name]!;
      const search = g.tier === 0 ? undefined : searchJson(gemSearch(this.b.game, name, g));
      const kind = g.support ? "support" : g.spirit ? "spirit" : "skill";
      const level = g.level > 1 ? [t.level(g.level)] : [];
      const given = this.gemless(name);
      // Path of Exile 2 makes a gem of an uncut one; Path of Exile's asks for a level and a place
      const need = given ? { text: given.from } : g.tier !== undefined ? { text: t.uncut(g.tier, kind), more: t.orMore, picture: picture(this.b.game, "items", UNCUT[kind])?.src } : { text: level[0] ?? t.level(1) };
      return { ...out, what: [g.support ? t.support : t.skill, ...(g.tier ? level : [])].join(t.sep), need, text: [this.gemNote(name)], how: g.tier === undefined ? [this.source(name)] : [], search };
    }
    if (kind === "passive") {
      const p = this.refs.passives[name]!;
      return { ...out, what: t.passiveKind[p.kind], text: this.stats(name), how: [] };
    }
    if (kind === "unique" || kind === "base") {
      const u = this.refs.uniques[name];
      const what = [t.slot[(u ?? this.refs.bases[name]!).at], t.level((u ?? this.refs.bases[name]!).level)].join(t.sep);
      // what the guide wants it for, in the first stage that does
      const wanted = this.b.stages.flatMap((s) => s.gear).find((g) => (g.uniques ?? g.bases)?.includes(name));
      return { ...out, what, text: wanted ? [this.plain(wanted.want)] : [], ...(u ? { mods: u.mods.map(this.line) } : {}), how: [u ? t.traded : t.dropped], search: searchJson(u ? uniqueSearch(this.refs, name) : baseSearch(name)) };
    }
    return { ...out, what: "", text: [this.termText(name)], how: [] };
  }

  /** Why a gem is none to be found; none: it is one. */
  gemless = (name: string): { badge: string; from: string } | null => {
    const { t } = this;
    const gem = this.refs.gems[name]!;
    if (gem.tier !== 0) return null;
    if (gem.worn) return { badge: t.ownItem, from: t.fromItem };
    if (gem.support) return { badge: t.ownLineage, from: t.fromLineage };
    const giver = giverOf(this.refs, name);
    return { badge: t.ownAscendancy, from: giver ? t.byPassive(this.passive(giver)) : t.fromAscendancy };
  };
  /** The level of the uncut gem that makes a gem, for the corner of its picture. */
  tier = (name: string) => {
    const { tier } = this.refs.gems[name]!;
    return tier ? { level: tier, title: this.card({ kind: "gem", name }).need!.text } : null;
  };
  icon = (r: NamedRef) => this.picture(r);

  /** A guide's text as HTML. */
  rich = (w: Words) => this.richText(this.words(w));
  richText = (text: string) => piecesOf(text).map((p) => (typeof p === "string" ? escape(p) : this.chip(p))).join("");

  /** Path of Exile: where a gem is had. */
  private source = (name: string): string => {
    const { t, refs: r, campaign: c } = this;
    const g = r.gems[name]!;
    const { given, sold } = gemOffers(c, g.offered, this.b.class, this.realm === "tencent");
    const of = (o: NonNullable<typeof given>) => [nameIn(c.quests![o.quest]!.name, this.lang), t.act(c.quests![o.quest]!.act)] as const;
    if (given) return t.given(...of(given));
    if (sold) return t.sold(sold.npc ? nameIn(c.npcs![sold.npc] ?? { en: sold.npc }, this.lang) : "", ...of(sold));
    return g.transfigured ? t.transfigured : t.traded;
  };

  // ---- what is copied

  code(v: Variant): string {
    return deflateSync(pobXml(this.b, this.refs, v, this.b.stages[0]!, (s) => this.words(s.name)), { level: 9 }).toString("base64").replace(/\+/g, "-").replace(/\//g, "_");
  }
  linksText = (v: Variant) => this.b.stages.map((s) => `${this.words(s.name)}\n${linksText(s, v, this.gem)}`).join("\n\n");

  /** The part of the tree a stage takes (or the whole way) as SVG shapes. */
  tree(s: Stage | null, v: Variant, width: number, tall: number) {
    const p = treePart(this.b, this.refs, s, v, width, tall);
    const round = (n: number) => String(Math.round(n));
    const lines = (state: string) => p.lines.filter((l) => l.state === state).map((l) => `M${l.from.map(round).join(" ")}L${l.to.map(round).join(" ")}`).join("");
    // a dot is a line of no length with round ends
    const dots = (list: { x: number; y: number }[]) => list.map((d) => `M${round(d.x)} ${round(d.y)}h0`).join("");
    const named = p.named.filter((n) => (s ? n.state === "now" : true));
    return {
      width: p.width,
      height: p.height,
      around: dots(p.around.filter((d) => !d.big)),
      aroundBig: dots(p.around.filter((d) => d.big)),
      later: lines("later"),
      laterDots: dots(p.dots.filter((d) => d.state === "later")),
      had: lines("had"),
      hadDots: dots(p.dots.filter((d) => d.state === "had")),
      now: lines("now"),
      nowDots: dots(p.dots.filter((d) => d.state === "now")),
      named,
      start: p.start,
    };
  }
}
export type TreeShapes = ReturnType<Guide["tree"]>;
