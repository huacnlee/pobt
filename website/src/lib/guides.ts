// The build guides as the site's pages take them: read from the app's own files (src/leveling: a file added to builds/ is
// a page more), with the game's words of the page's language and the links to buy. What a page shows of a stage is
// the app's own code (src/leveling/core/guide-page.ts).
import { readdirSync, readFileSync } from "node:fs";
import { join } from "node:path";
import { deflateSync } from "node:zlib";
import { baseSearch, type Build, type GameRef, gearSearch, type GearSearch, type GemNotes, gemOffers, gemSearch, type NamedRef, namesOf, piecesOf, type Refs, searchJson, type Slot, type Stage, type Terms, uniqueSearch, type Variant, type Words, wordsIn } from "../../../src/leveling/core/builds";
import { type Campaign, nameIn } from "../../../src/leveling/core/campaign";
import { linksText, pobXml, treePart } from "../../../src/leveling/core/guide-page";
import type { Language } from "./copy";
import { guideCopy } from "./guide-copy";
import { LEAGUES, type RealmId } from "./leagues";
import { type TencentWords, tradeHref } from "./trade";

/** The app's Leveling folder; another one's for a test of many guides. */
const ROOT = process.env.LEVELING_DIR ?? join(process.cwd(), "../src/leveling");
const json = <T>(file: string) => JSON.parse(readFileSync(join(ROOT, file), "utf8")) as T;

interface GameWords {
  gems: Record<string, { name: string; text: string | null }>;
  passives: Record<string, { name: string; stats: (string | null)[] }>;
  uniques: Record<string, string>;
  bases: Record<string, string>;
  tencent: Omit<TencentWords, "uniques">;
}
type AllWords = Record<"poe1" | "poe2", GameWords> & { classes: Record<string, string> };

const refs = json<Refs>("data/builds-ref.json");
const words = json<AllWords>("data/builds-words.json");
const terms = json<Terms>("data/terms.json");
const notes = json<GemNotes>("data/gem-notes.json");
const campaigns = { poe1: json<Campaign>("data/poe1.json"), poe2: json<Campaign>("data/poe2.json") };

/** Every guide, the first game's first, by class and name. */
export const guides: Build[] = readdirSync(join(ROOT, "builds"))
  .filter((f) => f.endsWith(".json"))
  .map((f) => json<Build>(`builds/${f}`))
  .sort((a, b) => a.game.localeCompare(b.game) || a.class.localeCompare(b.class) || a.id.localeCompare(b.id));

export const LANGUAGES: Language[] = ["en", "zh-CN"];
const base = import.meta.env.BASE_URL;
export const homePath = (l: Language) => (l === "en" ? base : `${base}zh-CN/`);
export const indexPath = (l: Language) => `${homePath(l)}guides/`;
export const guidePath = (l: Language, id: string) => `${indexPath(l)}${id}/`;

const escape = (s: string) => s.replace(/&/g, "&amp;").replace(/</g, "&lt;").replace(/>/g, "&gt;").replace(/"/g, "&quot;");
const slug = (s: string) => s.toLowerCase().replace(/[^a-z0-9]+/g, "-").replace(/^-|-$/g, "");
export const anchor = (kind: NamedRef["kind"], name: string) => `${kind === "base" || kind === "unique" ? "item" : kind}-${slug(name)}`;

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
  stats = (name: string) => this.refs.passives[name]!.stats.map((s, i) => (this.language === "en" ? s : (this.own.passives[name]!.stats[i] ?? s)));

  name = (r: NamedRef): string => {
    if (r.kind === "gem") return this.gem(r.name);
    if (r.kind === "passive") return this.passive(r.name);
    if (r.kind === "area") return this.area(r.name);
    if (r.kind === "term") return this.term(r.name);
    return this.item(r.name);
  };

  /** A text without its marks. */
  plain = (w: Words) => piecesOf(this.words(w)).map((p) => (typeof p === "string" ? p : this.name(p))).join("");

  /** A named thing in a line: a link to what it is, further down the page, with its drawn mark. */
  chip = (r: NamedRef): string => {
    if (r.kind === "area") return `<b class="area">${escape(this.name(r))}</b>`;
    const color = r.kind === "gem" ? ` ${this.refs.gems[r.name]!.color}${this.refs.gems[r.name]!.support ? " support" : ""}` : "";
    return `<a class="n ${r.kind}${color}" href="#${anchor(r.kind, r.name)}">${escape(this.name(r))}</a>`;
  };
  gemChip = (name: string) => this.chip({ kind: "gem", name });

  /** A guide's text as HTML. */
  rich = (w: Words) => piecesOf(this.words(w)).map((p) => (typeof p === "string" ? escape(p) : this.chip(p))).join("");

  source = (name: string): string => {
    const { t, refs: r, campaign: c } = this;
    const g = r.gems[name]!;
    if (g.tier !== undefined) return g.tier === 0 ? t.fromAscendancy : t.uncut(g.tier, g.support ? "support" : g.spirit ? "spirit" : "skill");
    const { given, sold } = gemOffers(c, g.offered, this.b.class, this.realm === "tencent");
    const of = (o: NonNullable<typeof given>) => [nameIn(c.quests![o.quest]!.name, this.lang), t.act(c.quests![o.quest]!.act)] as const;
    if (given) return t.given(...of(given));
    if (sold) return t.sold(sold.npc ? nameIn(c.npcs![sold.npc] ?? { en: sold.npc }, this.lang) : "", ...of(sold));
    return g.transfigured ? t.transfigured : t.traded;
  };

  // ---- buying

  private trade(query: object) {
    const search = searchJson(query);
    return { href: tradeHref(this.b.game, this.realm, LEAGUES[this.realm][this.b.game], search, this.tencent), "data-q": search, rel: "noopener nofollow", target: "_blank" };
  }
  /** The attributes of a link that buys a gem; null for one an ascendancy passive gives. */
  buyGem = (name: string) => (this.refs.gems[name]!.tier === 0 ? null : this.trade(gemSearch(this.b.game, name, this.refs.gems[name]!)));
  buyItem = (name: string) => this.trade(name in this.refs.uniques ? uniqueSearch(this.refs, name) : baseSearch(name));
  buyGear = (s: GearSearch, stage: Stage) => this.trade(gearSearch(this.refs, s, stage.acts.length ? stage.to : null));

  // ---- what is copied

  code(v: Variant): string {
    return deflateSync(pobXml(this.b, this.refs, v, this.b.stages[0]!, (s) => this.words(s.name)), { level: 9 }).toString("base64").replace(/\+/g, "-").replace(/\//g, "_");
  }
  linksText = (v: Variant) => this.b.stages.map((s) => `${this.words(s.name)}\n${linksText(s, v, this.gem)}`).join("\n\n");

  /** Everything the guide names, for the list at the page's end; in no text twice. */
  named() {
    const n = namesOf(this.b);
    return { gems: n.gem, passives: n.passive, items: [...n.unique, ...n.base], terms: n.term };
  }
  level = (item: string) => (this.refs.uniques[item] ?? this.refs.bases[item]!).level;
  slotOf = (item: string): Slot => (this.refs.uniques[item] ?? this.refs.bases[item]!).at;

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
