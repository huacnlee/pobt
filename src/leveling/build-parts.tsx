// The parts a build guide's page is made of (BuildGuide.tsx): a text with the picture of what it names beside the name,
// gems as linked sockets, items, passives, the part of the tree a stage is about, and the equipment sheet.
import { Canvas, computed, Image, type JSX, resource, Text, token, View } from "nsh";
import { t } from "nsh/i18n";
import { Pob } from "pobt/native";
import { GameArt } from "../editor/art";
import { language, tr } from "../editor/i18n";
import { isTencent, marketRealm } from "../editor/market-realm";
import { tx } from "../market/data/i18n";
import { HoverCard, Icon, type IconName, IconButton } from "../ui";
import { actName } from "./Areas";
import { buy, gameName, gemNotes, passiveName, terms } from "./build-choice";
import { baseSearch, type Build, type GameRef, type GemRef, gemOffers, gemSearch, type LinkGroup, type NamedRef, piecesOf, type Slot, type Stage, uniqueSearch, type Variant, type Words, wordsIn } from "./core/builds";
import { type Campaign, type Lang, nameIn } from "./core/campaign";
import { type SheetPlace, treePart } from "./core/guide-page";

export const lang = (): Lang => (language() ?? "en") as Lang;
export const words = (w: Words) => wordsIn(w, lang());

const GEM_TEXT: Record<GemRef["color"], string> = { str: "text-gem-str", dex: "text-gem-dex", int: "text-gem-int", white: "text-gem-white" };
const GEM_EDGE: Record<GemRef["color"], string> = { str: "border-gem-str", dex: "border-gem-dex", int: "border-gem-int", white: "border-gem-white" };

/** What a guide's parts need: the guide, its game's data, its variant, and the way to an area's page (none with no log). */
export interface Context {
  build: Build;
  data: GameRef;
  campaign: Campaign;
  variant: Variant;
  onArea?: (id: string) => void;
}

/** The game's own name of what a text names; a term's in the guide's words. */
export function refName(c: Context, r: NamedRef): string {
  if (r.kind === "term") return words(terms()![r.name]!.name);
  if (r.kind === "area") return nameIn(c.campaign.areas[r.name]!.name, lang());
  if (r.kind === "passive") return passiveName(r.name);
  return gameName(c.build.game, r.name, r.kind, r.kind === "gem" && c.data.gems[r.name]!.support);
}
export const gemName = (c: Context, name: string) => refName(c, { kind: "gem", name });

/** A text's words alone, names in the game's. */
export const plain = (c: Context, w: Words) => piecesOf(words(w)).map((p) => (typeof p === "string" ? p : refName(c, p))).join("");

/** Where a gem comes from: the quest that gives it to the class, or who sells it; Path of Exile 2's, the uncut gem. */
export function sourceOf(c: Context, name: string): string {
  const g = c.data.gems[name]!;
  if (g.tier !== undefined) {
    if (g.tier === 0) return t(g.worn ? "leveling.build.fromItem" : "leveling.build.fromAscendancy");
    return t(g.support ? "leveling.build.uncutSupport" : g.spirit ? "leveling.build.uncutSpirit" : "leveling.build.uncutSkill", { n: g.tier });
  }
  const { given, sold } = gemOffers(c.campaign, g.offered, c.build.class, isTencent(marketRealm("poe1")));
  const quest = (o: NonNullable<typeof given>) => ({ quest: nameIn(c.campaign.quests![o.quest]!.name, lang()), act: actName(c.campaign.quests![o.quest]!.act), npc: o.npc ? nameIn(c.campaign.npcs![o.npc] ?? { en: o.npc }, lang()) : "" });
  if (given) return t("leveling.build.given", quest(given));
  if (sold) return t("leveling.build.sold", quest(sold));
  if (g.transfigured) return t("leveling.build.transfigured");
  return t("leveling.build.traded");
}

// ---- pictures

/** A picture out of the installed Path of Building's tree: a passive's icon, an ascendancy's art. */
export function TreeArt(props: { c: Context; icon: string; name: string; size: number; round?: boolean }) {
  const picture = resource(
    () => [props.c.build.game, props.c.data.tree, props.icon] as const,
    async ([game, tree, icon]) => (JSON.parse((await Pob.passivePictures(game, tree, JSON.stringify([icon]))) || "[]") as string[])[0] ?? "",
  );
  return (
    <View class={`shrink-0 items-center justify-center overflow-hidden ${props.round === false ? "" : "rounded-full"}`} style={{ width: props.size, height: props.size }}>
      <If when={picture()} else={<Icon name="star" size="sm" tone="primary" />}>
        {(uri) => <Image src={uri()} style={{ width: props.size, height: props.size, objectFit: "contain" }} accessibilityLabel={props.name} />}
      </If>
    </View>
  );
}

const itemRef = (c: Context, name: string, unique: boolean) => (unique ? c.data.uniques[name]! : c.data.bases[name]!);

function ItemArt(props: { c: Context; name: string; unique: boolean; size: number }) {
  return <GameArt game={props.c.build.game} name={props.name} base={props.unique ? props.c.data.uniques[props.name]!.base : props.name} unique={props.unique} size={props.size} />;
}

/** The picture of what a text names. */
function RefArt(props: { c: Context; r: NamedRef; size: number }) {
  const r = props.r;
  if (r.kind === "gem") return <GameArt game={props.c.build.game} name={r.name} id={props.c.data.gems[r.name]!.id} size={props.size} />;
  if (r.kind === "unique" || r.kind === "base") return <ItemArt c={props.c} name={r.name} unique={r.kind === "unique"} size={props.size} />;
  return <TreeArt c={props.c} icon={props.c.data.passives[r.name]!.icon} name={r.name} size={props.size} />;
}

// ---- what shows as the pointer rests

export function GemCard(props: { c: Context; name: string }) {
  const g = () => props.c.data.gems[props.name]!;
  const note = () => gemNotes()?.[props.c.build.game][props.name];
  return (
    <View class="gap-1.5">
      <View class="flex-row items-center gap-2">
        <GameArt game={props.c.build.game} name={props.name} id={g().id} size={40} />
        <View>
          <Text class={`text-base font-semibold ${GEM_TEXT[g().color]}`}>{gemName(props.c, props.name)}</Text>
          <Text class="text-xs text-muted-foreground">{t(g().support ? "leveling.build.isSupport" : "leveling.build.isSkill")}</Text>
        </View>
      </View>
      <If when={note()}>{(n) => <Text class="text-sm text-popover-foreground">{words(n())}</Text>}</If>
      {/* the game's own words, where they say more and are had in the language */}
      <If when={!note() || lang() === "en" || tr(g().text) !== g().text}>
        <Text class="text-xs text-muted-foreground">{tr(g().text)}</Text>
      </If>
      <If when={g().level > 1}>
        <Text class="text-xs text-muted-foreground">{t("leveling.build.fromLevel", { level: g().level })}</Text>
      </If>
      <Text class="text-xs text-primary">{sourceOf(props.c, props.name)}</Text>
    </View>
  );
}

export function PassiveCard(props: { c: Context; name: string }) {
  const p = () => props.c.data.passives[props.name]!;
  return (
    <View class="gap-1">
      <View class="flex-row items-center gap-2">
        <TreeArt c={props.c} icon={p().icon} name={props.name} size={36} />
        <Text class="text-base font-semibold text-primary">{passiveName(props.name)}</Text>
      </View>
      <Each of={p().stats}>{(s) => <Text class="text-sm text-popover-foreground">{tr(s())}</Text>}</Each>
    </View>
  );
}

function RefCard(props: { c: Context; r: NamedRef }) {
  const r = props.r;
  if (r.kind === "gem") return <GemCard c={props.c} name={r.name} />;
  if (r.kind === "passive") return <PassiveCard c={props.c} name={r.name} />;
  if (r.kind === "term")
    return (
      <View class="gap-1">
        <Text class="text-sm font-semibold text-primary">{refName(props.c, r)}</Text>
        <Text class="text-sm text-popover-foreground">{words(terms()![r.name]!.text)}</Text>
      </View>
    );
  return (
    <View class="flex-row items-center gap-3">
      <ItemArt c={props.c} name={r.name} unique={r.kind === "unique"} size={64} />
      <View>
        <Text class={`text-sm font-semibold ${r.kind === "unique" ? "text-rarity-unique" : "text-foreground"}`}>{refName(props.c, r)}</Text>
        <Text class="text-xs text-muted-foreground">{t("leveling.build.fromLevel", { level: itemRef(props.c, r.name, r.kind === "unique").level })}</Text>
      </View>
    </View>
  );
}

// ---- a text

const refClass = (c: Context, r: NamedRef) =>
  r.kind === "gem" ? `font-medium ${GEM_TEXT[c.data.gems[r.name]!.color]}` : r.kind === "unique" ? "font-medium text-rarity-unique" : r.kind === "passive" ? "font-medium text-primary" : r.kind === "term" ? "underline decoration-dotted" : "font-medium text-foreground";

/** A guide's text: what it names has its picture beside it, the game's own name and colour, and says what it is as the
 * pointer rests; an area pressed goes to its page. */
export function Rich(props: { c: Context; text: Words; class?: string; size?: number }) {
  const cls = () => props.class ?? "text-sm text-foreground";
  return (
    <Text class={cls()}>
      <Each of={piecesOf(words(props.text))}>
        {(p) => {
          const x = p();
          if (typeof x === "string") return <Text>{x}</Text>;
          const own = refName(props.c, x);
          if (x.kind === "area") {
            const go = props.c.onArea;
            return go ? (
              <Text role="link" class="cursor-pointer font-medium text-primary underline" onPress={() => go(x.name)}>
                {own}
              </Text>
            ) : (
              <Text class="font-medium">{own}</Text>
            );
          }
          return (
            <View class="align-middle" copyText={own} accessibilityLabel={own}>
              <HoverCard content={() => <RefCard c={props.c} r={x} />}>
                <View class="flex-row items-center gap-1 px-0.5">
                  <If when={x.kind !== "term"}>
                    <RefArt c={props.c} r={x} size={props.size ?? 22} />
                  </If>
                  <Text class={`${cls()} ${refClass(props.c, x)}`}>{own}</Text>
                </View>
              </HoverCard>
            </View>
          );
        }}
      </Each>
    </Text>
  );
}

export function Lines(props: { c: Context; list: Words[]; icon: IconName; tone: "up" | "warning" | "muted" | "primary" }) {
  return (
    <View class="gap-2">
      <Each of={props.list}>
        {(w) => (
          <View class="flex-row items-start gap-2.5">
            <View class="mt-1">
              <Icon name={props.icon} size="sm" tone={props.tone} />
            </View>
            <View class="flex-1">
              <Rich c={props.c} text={w()} />
            </View>
          </View>
        )}
      </Each>
    </View>
  );
}

// ---- gems

/** A gem in its socket, its name under it; pressed, it is looked for on the trade site. */
function Socket(props: { c: Context; name: string; first: boolean; fresh: boolean }) {
  const g = () => props.c.data.gems[props.name]!;
  const own = () => gemName(props.c, props.name);
  const sold = () => g().tier !== 0;
  return (
    <HoverCard content={() => <GemCard c={props.c} name={props.name} />}>
      <View
        class={`w-22 items-center gap-1 ${sold() ? "cursor-pointer" : ""}`}
        role={sold() ? "button" : undefined}
        accessibilityLabel={sold() ? t("leveling.build.buy", { name: own() }) : own()}
        testID={`buy-${props.name}`}
        onPress={() => sold() && void buy(props.c.build.game, gemSearch(props.c.build.game, props.name, g()))}
      >
        <View class="h-14 items-center justify-center">
          <View class={`items-center justify-center border-2 bg-background ${GEM_EDGE[g().color]} ${g().support ? "size-12 rounded-full" : "size-14 rounded-(--radius)"}`}>
            <GameArt game={props.c.build.game} name={props.name} id={g().id} size={props.first ? 48 : 40} />
          </View>
          <If when={props.fresh}>
            <View class="absolute -right-1 top-0 size-3 rounded-full border border-background bg-primary" accessibilityLabel={t("leveling.build.new")} />
          </If>
        </View>
        <Text class={`text-center text-xs leading-tight ${GEM_TEXT[g().color]}`}>{own()}</Text>
      </View>
    </HoverCard>
  );
}

/** Linked gems, joined as their sockets are. */
export function Sockets(props: { c: Context; link: LinkGroup; fresh?: string[] }) {
  return (
    <View class="flex-row flex-wrap items-start gap-y-2">
      <Each of={props.link.gems} key={(n) => n}>
        {(n, i) => (
          <View class="flex-row items-start">
            <If when={i() > 0}>
              <View class="-mx-4 mt-6.5 h-1 w-8 bg-trim-hi" />
            </If>
            <Socket c={props.c} name={n()} first={i() === 0} fresh={!!props.fresh?.includes(n())} />
          </View>
        )}
      </Each>
    </View>
  );
}

// ---- passives

export function PassiveTile(props: { c: Context; name: string }) {
  return (
    <HoverCard content={() => <PassiveCard c={props.c} name={props.name} />}>
      <View class="flex-row items-center gap-2 pr-2">
        <TreeArt c={props.c} icon={props.c.data.passives[props.name]!.icon} name={props.name} size={44} />
        <Text class="text-sm font-medium text-primary">{passiveName(props.name)}</Text>
      </View>
    </HoverCard>
  );
}

/** The part of the passive tree a stage is about: the way it adds in gold, what is had before it dimmer. */
export function TreePicture(props: { c: Context; stage: Stage; width: number; tall: number }) {
  const part = computed(() => treePart(props.c.build, props.c.data, props.stage, props.c.variant, props.width, props.tall));
  const shown = () => part().named.filter((n) => n.state !== "later");
  return (
    <View class="overflow-hidden rounded-(--radius) border border-trim bg-background" style={{ width: props.width, height: part().height }} testID="build-tree" accessibilityLabel={t("leveling.build.treeAlt", { names: shown().map((n) => passiveName(n.name)).join(", ") })}>
      <Canvas
        class="absolute inset-0"
        accessibilityElementsHidden
        draw={(cx) => {
          const p = part();
          const dot = (x: number, y: number, r: number, color: string) => {
            cx.fillStyle = color;
            cx.beginPath();
            cx.arc(x, y, r, 0, Math.PI * 2);
            cx.fill();
          };
          for (const a of p.around) dot(a.x, a.y, a.big ? 3.5 : 1.8, token("border"));
          for (const state of ["later", "had", "now"] as const) {
            cx.strokeStyle = state === "now" ? token("primary") : state === "had" ? token("trim") : token("border");
            cx.lineWidth = state === "now" ? 3 : 2;
            for (const l of p.lines.filter((x) => x.state === state)) {
              cx.beginPath();
              cx.moveTo(l.from[0], l.from[1]);
              cx.lineTo(l.to[0], l.to[1]);
              cx.stroke();
            }
          }
          for (const d of p.dots) dot(d.x, d.y, d.state === "now" ? 5 : 3.5, d.state === "now" ? token("primary") : d.state === "had" ? token("trim-hi") : token("border"));
          dot(p.start.x, p.start.y, 9, token("jewel"));
        }}
      />
      <Each of={shown()} key={(n) => n.name}>
        {(n) => {
          const size = () => (n().state === "now" ? 34 : 22);
          return (
            <View style={{ position: "absolute", left: n().x - size() / 2, top: n().y - size() / 2 }}>
              <HoverCard content={() => <PassiveCard c={props.c} name={n().name} />}>
                <View class={`rounded-full border-2 bg-background ${n().state === "now" ? "border-primary" : "border-trim opacity-70"}`}>
                  <TreeArt c={props.c} icon={props.c.data.passives[n().name]!.icon} name={n().name} size={size() - 4} />
                </View>
              </HoverCard>
            </View>
          );
        }}
      </Each>
    </View>
  );
}

// ---- items

export function ItemTile(props: { c: Context; name: string; unique: boolean }) {
  const own = () => gameName(props.c.build.game, props.name, props.unique ? "unique" : "base");
  return (
    <View class="flex-row items-center gap-2 rounded-(--radius) border border-border bg-background py-1 pl-1.5 pr-1">
      <ItemArt c={props.c} name={props.name} unique={props.unique} size={52} />
      <View>
        <Text class={`text-sm font-medium ${props.unique ? "text-rarity-unique" : "text-foreground"}`}>{own()}</Text>
        <Text class="text-xs text-muted-foreground">{t("leveling.build.fromLevel", { level: itemRef(props.c, props.name, props.unique).level })}</Text>
      </View>
      <IconButton
        icon="shopping-cart"
        size="sm"
        label={t("leveling.build.buy", { name: own() })}
        testID={`buy-${props.name}`}
        onPress={() => void buy(props.c.build.game, props.unique ? uniqueSearch(props.c.data, props.name) : baseSearch(props.name))}
      />
    </View>
  );
}

const SLOT_KEYS: Record<Slot, string> = {
  weapon: "leveling.build.slot.weapon",
  helmet: "leveling.build.slot.helmet",
  offhand: "leveling.build.slot.offhand",
  amulet: "leveling.build.slot.amulet",
  body: "leveling.build.slot.body",
  ring: "leveling.build.slot.ring",
  gloves: "leveling.build.slot.gloves",
  belt: "leveling.build.slot.belt",
  boots: "leveling.build.slot.boots",
  flask: "leveling.build.slot.flask",
  charm: "leveling.build.slot.charm",
  jewel: "leveling.build.slot.jewel",
};
export const slotName = (at: Slot) => tx(SLOT_KEYS[at]);

/** The equipment as the game lays it out: what this stage asks for is lit, the rest is worn as it comes. */
export function Sheet(props: { c: Context; rows: SheetPlace[][] }) {
  return (
    <View class="gap-1.5 self-start" testID="build-sheet">
      <Each of={props.rows}>
        {(row) => (
          <View class="flex-row justify-center gap-1.5">
            <Each of={row()} key={(p) => p.at}>
              {(p) => {
                const cell = (
                  <View class={`size-23 items-center justify-end gap-0.5 rounded-(--radius) border bg-background p-1 ${p().gear ? "border-primary" : "border-border opacity-40"}`}>
                    <View class="flex-1 items-center justify-center">
                      <If when={p().item}>{(i) => <ItemArt c={props.c} name={i().name} unique={i().unique} size={56} />}</If>
                    </View>
                    <Text class={`text-xs ${p().item?.unique ? "text-rarity-unique" : "text-muted-foreground"}`}>{slotName(p().at)}</Text>
                  </View>
                );
                return (
                  <HoverCard disabled={!p().gear} content={(): JSX.Element => <If when={p().gear}>{(g) => <Rich c={props.c} text={g().want} class="text-sm text-popover-foreground" />}</If>}>
                    {cell}
                  </HoverCard>
                );
              }}
            </Each>
          </View>
        )}
      </Each>
    </View>
  );
}
