// The build guide: a build chosen by game and class, its variant (a league's start, or with currency), then the whole of
// it from the first area to maps, stage by stage, the one the player is at first; or its setup alone. Beside the
// campaign, `BuildNow` says what the build does in the act the player is in.
import { computed, effect, Image, type JSX, resource, signal, Text, untracked, View } from "nsh";
import { t } from "nsh/i18n";
import { Pob } from "pobt/native";
import { appGame, chooseAppGame } from "../app-settings";
import { GameArt, needArt } from "../editor/art";
import { language, tr } from "../editor/i18n";
import { isTencent, marketRealm } from "../editor/market-realm";
import { Badge, Button, Card, Checkbox, Empty, HoverCard, Icon, IconButton, Row, Section, Segmented, Spinner } from "../ui";
import { baseSearch, type Build, type Gear, type GameRef, gearSearch, type GemRef, gemOffers, gemSearch, type LinkGroup, type NamedRef, piecesOf, shownIn, type Stage, stageAt, stepsIn, uniqueSearch, type Variant, VARIANTS, type Words, wordsIn } from "./core/builds";
import { type Campaign, type Lang, nameIn } from "./core/campaign";
import { buildOf, builds, buy, choose, gameName, keep, kept, refs, stepKey, tick, untickAll } from "./build-choice";
import { actName } from "./Areas";
import type { GameId, Watched } from "./store";

const lang = (): Lang => (language() ?? "en") as Lang;
const words = (w: Words) => wordsIn(w, lang());

const GEM_TEXT: Record<GemRef["color"], string> = { str: "text-gem-str", dex: "text-gem-dex", int: "text-gem-int", white: "text-gem-white" };

/** What a guide's parts need: the guide, its game's data, its variant, and the way to an area's page (none with no log). */
interface Context {
  build: Build;
  data: GameRef;
  campaign: Campaign;
  variant: Variant;
  onArea?: (id: string) => void;
}

/** The game's own name of what a text names. */
function refName(c: Context, r: NamedRef): string {
  if (r.kind === "area") return nameIn(c.campaign.areas[r.name]!.name, lang());
  if (r.kind === "passive") return tr(r.name);
  return gameName(c.build.game, r.name, r.kind, r.kind === "gem" && c.data.gems[r.name]!.support);
}

const refClass = (c: Context, r: NamedRef) =>
  r.kind === "gem" ? GEM_TEXT[c.data.gems[r.name]!.color] : r.kind === "unique" ? "text-rarity-unique" : r.kind === "passive" ? "text-primary" : "text-foreground";

/** A guide's text, what it names in the game's words and colours; an area pressed goes to its page. */
function BuildText(props: { c: Context; text: Words; class?: string }) {
  return (
    <Text class={props.class ?? "text-sm text-foreground"}>
      <Each of={piecesOf(words(props.text))}>
        {(p) => {
          const x = p();
          if (typeof x === "string") return <Text>{x}</Text>;
          const go = x.kind === "area" ? props.c.onArea : undefined;
          return go ? (
            <Text role="link" class="cursor-pointer text-primary underline" onPress={() => go(x.name)}>
              {refName(props.c, x)}
            </Text>
          ) : (
            <Text class={`font-medium ${refClass(props.c, x)}`}>{refName(props.c, x)}</Text>
          );
        }}
      </Each>
    </Text>
  );
}

function Bullets(props: { c: Context; list: Words[]; icon: "check" | "triangle-alert" | "info"; tone: "up" | "warning" | "muted" }) {
  return (
    <View class="gap-1.5">
      <Each of={props.list}>
        {(w) => (
          <View class="flex-row items-start gap-2">
            <View class="mt-0.5">
              <Icon name={props.icon} size="sm" tone={props.tone} />
            </View>
            <BuildText c={props.c} text={w()} class="flex-1 text-sm text-foreground" />
          </View>
        )}
      </Each>
    </View>
  );
}

/** Where a gem comes from: the quest that gives it to the class, or who sells it; Path of Exile 2's, the uncut gem. */
function sourceOf(c: Context, name: string): string {
  const g = c.data.gems[name]!;
  if (g.tier !== undefined) {
    if (g.tier === 0) return t("leveling.build.fromAscendancy");
    return t(g.support ? "leveling.build.uncutSupport" : g.spirit ? "leveling.build.uncutSpirit" : "leveling.build.uncutSkill", { n: g.tier });
  }
  const { given, sold } = gemOffers(c.campaign, g.id, c.build.class, isTencent(marketRealm("poe1")));
  const quest = (o: NonNullable<typeof given>) => ({ quest: nameIn(c.campaign.quests![o.quest]!.name, lang()), act: actName(c.campaign.quests![o.quest]!.act), npc: o.npc ? nameIn(c.campaign.npcs![o.npc] ?? { en: o.npc }, lang()) : "" });
  if (given) return t("leveling.build.given", quest(given));
  if (sold) return t("leveling.build.sold", quest(sold));
  return t("leveling.build.traded");
}

/** One gem of a link: its picture and name, what it does and where it comes from as the pointer rests, and a way to buy it. */
function GemTile(props: { c: Context; name: string }) {
  const g = () => props.c.data.gems[props.name]!;
  const own = () => gameName(props.c.build.game, props.name, "gem", g().support);
  return (
    <HoverCard
      content={() => (
        <View class="gap-1">
          <Text class={`text-sm font-semibold ${GEM_TEXT[g().color]}`}>{own()}</Text>
          <If when={g().level > 1}>
            <Text class="text-xs text-muted-foreground">{t("leveling.build.fromLevel", { level: g().level })}</Text>
          </If>
          <Text class="text-sm text-popover-foreground">{tr(g().text)}</Text>
          <Text class="text-xs text-muted-foreground">{sourceOf(props.c, props.name)}</Text>
        </View>
      )}
    >
      <View class="h-10 flex-row items-center gap-1.5 rounded-(--radius) border border-border bg-background pl-1.5 pr-1">
        <GameArt game={props.c.build.game} name={props.name} id={g().id} size={28} />
        <Text class={`text-sm ${GEM_TEXT[g().color]}`}>{own()}</Text>
        <If when={g().tier !== 0}>
          <IconButton icon="shopping-cart" size="sm" label={t("leveling.build.buy", { name: own() })} testID={`buy-${props.name}`} onPress={() => void buy(props.c.build.game, gemSearch(props.c.build.game, props.name, g()))} />
        </If>
      </View>
    </HoverCard>
  );
}

/** A stage's links; under each, where the gems no stage before it had come from. */
function Links(props: { c: Context; stage: Stage; brief: boolean }) {
  const links = (s: Stage): LinkGroup[] => shownIn(s.links, props.c.variant);
  const had = () => new Set(props.c.build.stages.slice(0, props.c.build.stages.findIndex((s) => s.id === props.stage.id)).flatMap((s) => links(s).flatMap((l) => l.gems)));
  const fresh = (l: LinkGroup) => l.gems.filter((n) => !had().has(n));
  return (
    <View class="gap-3">
      <Each of={links(props.stage)}>
        {(l) => (
          <View class="gap-1.5" testID="build-link">
            <View class="flex-row flex-wrap items-center gap-1">
              <Each of={l().gems} key={(n) => n}>
                {(n, i) => (
                  <View class="flex-row items-center gap-1">
                    <If when={i() > 0}>
                      <View class="h-0.5 w-2 bg-trim" />
                    </If>
                    <GemTile c={props.c} name={n()} />
                  </View>
                )}
              </Each>
              <If when={l().set}>{(n) => <Badge label={t("leveling.build.set", { n: n() })} tone="primary" />}</If>
              <If when={l().optional}>
                <Badge label={t("leveling.optional")} />
              </If>
            </View>
            <BuildText c={props.c} text={l().role} class="text-sm text-muted-foreground" />
            <If when={!props.brief && fresh(l()).length}>
              <Text class="text-xs text-muted-foreground">{fresh(l()).map((n) => `${refName(props.c, { kind: "gem", name: n })}: ${sourceOf(props.c, n)}`).join(" · ")}</Text>
            </If>
          </View>
        )}
      </Each>
    </View>
  );
}

/** A passive: its picture out of the installed Path of Building's tree, its stats as the pointer rests. */
function PassiveTile(props: { c: Context; name: string }) {
  const p = () => props.c.data.passives[props.name]!;
  const picture = resource(
    () => [props.c.build.game, props.c.data.tree, p().icon] as const,
    async ([game, tree, icon]) => (JSON.parse((await Pob.passivePictures(game, tree, JSON.stringify([icon]))) || "[]") as string[])[0] ?? "",
  );
  return (
    <HoverCard
      content={() => (
        <View class="gap-1">
          <Text class="text-sm font-semibold text-primary">{tr(props.name)}</Text>
          <Each of={p().stats}>{(s) => <Text class="text-sm text-popover-foreground">{tr(s())}</Text>}</Each>
        </View>
      )}
    >
      <View class="h-10 flex-row items-center gap-1.5 rounded-full border border-border bg-background pl-1.5 pr-3">
        <View class="size-7 items-center justify-center overflow-hidden rounded-full">
          <If when={picture()} else={<Icon name="star" size="sm" tone="primary" />}>
            {(uri) => <Image src={uri()} style={{ width: 28, height: 28, objectFit: "contain" }} accessibilityLabel={props.name} />}
          </If>
        </View>
        <Text class="text-sm text-foreground">{tr(props.name)}</Text>
      </View>
    </HoverCard>
  );
}

function Passives(props: { c: Context; list: { names: string[]; why: Words }[] }) {
  return (
    <View class="gap-3">
      <Each of={props.list}>
        {(p) => (
          <View class="gap-1.5">
            <View class="flex-row flex-wrap items-center gap-1.5">
              <Each of={p().names} key={(n) => n}>{(n) => <PassiveTile c={props.c} name={n()} />}</Each>
            </View>
            <BuildText c={props.c} text={p().why} class="text-sm text-muted-foreground" />
          </View>
        )}
      </Each>
    </View>
  );
}

/** What to wear: each slot's want, the uniques and bases named with their pictures, and the searches of them. */
function GearList(props: { c: Context; gear: Gear[]; level: number | null }) {
  const game = () => props.c.build.game;
  const items = (g: Gear) => [...(g.uniques ?? []).map((name) => ({ name, unique: true })), ...(g.bases ?? []).map((name) => ({ name, unique: false }))];
  return (
    <View class="gap-3">
      <Each of={props.gear}>
        {(g) => (
          <View class="gap-1.5" testID="build-gear">
            <View class="flex-row items-start gap-3">
              <Text class="w-28 text-sm font-medium text-foreground">{words(g().slot)}</Text>
              <BuildText c={props.c} text={g().want} class="flex-1 text-sm text-foreground" />
              <If when={g().search}>
                {(s) => <Button label={t("leveling.build.search")} icon="shopping-cart" size="sm" onPress={() => void buy(game(), gearSearch(props.c.data, s(), props.level))} />}
              </If>
            </View>
            <If when={items(g()).length}>
              <View class="flex-row flex-wrap gap-1.5 pl-28">
                <Each of={items(g())} key={(i) => i.name}>
                  {(i) => {
                    const own = () => gameName(game(), i().name, i().unique ? "unique" : "base");
                    const level = () => (i().unique ? props.c.data.uniques[i().name]! : props.c.data.bases[i().name]!).level;
                    return (
                      <View class="h-12 flex-row items-center gap-1.5 rounded-(--radius) border border-border bg-background pl-1.5 pr-1">
                        <GameArt game={game()} name={i().name} base={i().unique ? props.c.data.uniques[i().name]!.base : i().name} unique={i().unique} size={40} />
                        <View>
                          <Text class={`text-sm ${i().unique ? "text-rarity-unique" : "text-foreground"}`}>{own()}</Text>
                          <Text class="text-xs text-muted-foreground">{t("leveling.build.fromLevel", { level: level() })}</Text>
                        </View>
                        <IconButton
                          icon="shopping-cart"
                          size="sm"
                          label={t("leveling.build.buy", { name: own() })}
                          testID={`buy-${i().name}`}
                          onPress={() => void buy(game(), i().unique ? uniqueSearch(props.c.data, i().name) : baseSearch(i().name))}
                        />
                      </View>
                    );
                  }}
                </Each>
              </View>
            </If>
          </View>
        )}
      </Each>
    </View>
  );
}

function Steps(props: { c: Context; stage: Stage; only?: string }) {
  const list = () => (props.only ? stepsIn(props.stage, props.c.variant, props.only) : shownIn(props.stage.steps, props.c.variant));
  return (
    <View class="gap-0.5">
      <Each of={list()} key={(s) => s.id}>
        {(s) => {
          const key = () => stepKey(props.c.build, props.stage.id, s().id);
          const label = () => piecesOf(words(s().text)).map((p) => (typeof p === "string" ? p : refName(props.c, p))).join("");
          return (
            <View class="flex-row items-start gap-1">
              <View class="pt-0.5">
                <Checkbox hideLabel label={label()} checked={kept().done.includes(key())} onChange={(on) => tick(key(), on)} />
              </View>
              <BuildText c={props.c} text={s().text} class={`flex-1 pl-1.5 text-sm ${kept().done.includes(key()) ? "text-muted-foreground" : "text-foreground"}`} />
            </View>
          );
        }}
      </Each>
    </View>
  );
}

/** Two columns that become one where there is no room. */
const Columns = (props: { children: JSX.Element }) => <View class="flex-row flex-wrap items-start gap-4">{props.children}</View>;
const Column = (props: { children: JSX.Element }) => <View class="min-w-96 flex-1 gap-4">{props.children}</View>;

function StageCards(props: { c: Context; stage: Stage; brief: boolean }) {
  const v = () => props.c.variant;
  // past the campaign nothing is worn at too high a level
  const level = () => (props.stage.acts.length ? props.stage.to : null);
  return (
    <Columns>
      <Column>
        <Card title={t("leveling.build.links")} bodyClass="p-4" testID="build-links">
          <Links c={props.c} stage={props.stage} brief={props.brief} />
        </Card>
        <If when={!props.brief}>
          <Card title={t("leveling.build.steps")} bodyClass="p-4" testID="build-steps">
            <Steps c={props.c} stage={props.stage} />
          </Card>
        </If>
      </Column>
      <Column>
        <Card title={t("leveling.build.gear")} bodyClass="p-4" testID="build-gears">
          <GearList c={props.c} gear={shownIn(props.stage.gear, v())} level={level()} />
        </Card>
        <Card title={t("leveling.build.passives")} bodyClass="p-4" testID="build-passives">
          <Passives c={props.c} list={shownIn(props.stage.passives, v())} />
        </Card>
        <If when={!props.brief}>
          <Card title={t("leveling.build.wrong")} bodyClass="p-4 gap-3" testID="build-wrong">
            <Each of={shownIn(props.stage.wrong, v())}>
              {(w) => (
                <View class="gap-0.5">
                  <BuildText c={props.c} text={w().problem} class="text-sm font-medium text-foreground" />
                  <BuildText c={props.c} text={w().fix} class="text-sm text-muted-foreground" />
                </View>
              )}
            </Each>
          </Card>
        </If>
      </Column>
    </Columns>
  );
}

/** What does not change with the stage: who it is for, how it plays, its ascendancy. */
function About(props: { c: Context; brief: boolean }) {
  const b = () => props.c.build;
  return (
    <Columns>
      <Column>
        <Card title={t("leveling.build.rotation")} bodyClass="p-4 gap-3" testID="build-rotation">
          <Each of={b().rotation}>
            {(r) => (
              <View class="gap-1.5">
                <View class="flex-row flex-wrap items-center gap-1.5">
                  <Text class="w-28 text-sm font-medium text-foreground">{words(r().when)}</Text>
                  <Each of={r().gems} key={(n) => n}>{(n) => <GemTile c={props.c} name={n()} />}</Each>
                </View>
                <BuildText c={props.c} text={r().how} class="text-sm text-muted-foreground" />
              </View>
            )}
          </Each>
        </Card>
        <Card title={t("leveling.build.mechanics")} bodyClass="p-4">
          <Bullets c={props.c} list={b().mechanics} icon="info" tone="muted" />
        </Card>
      </Column>
      <Column>
        <Card title={`${t("leveling.build.ascendancy")} · ${tr(b().ascendancy)}`} bodyClass="p-4 gap-3" testID="build-ascendancy">
          <Each of={b().ascend}>
            {(a) => (
              <View class="gap-1.5">
                <BuildText c={props.c} text={a().when} class="text-xs text-muted-foreground" />
                <View class="flex-row flex-wrap gap-1.5">
                  <Each of={a().names} key={(n) => n}>{(n) => <PassiveTile c={props.c} name={n()} />}</Each>
                </View>
                <BuildText c={props.c} text={a().why} class="text-sm text-muted-foreground" />
              </View>
            )}
          </Each>
        </Card>
        <If when={!props.brief}>
          <Card title={t("leveling.build.judge")} bodyClass="p-4 gap-4">
            <BuildText c={props.c} text={b().suits} />
            <Section title={t("leveling.build.strengths")}>
              <Bullets c={props.c} list={b().strengths} icon="check" tone="up" />
            </Section>
            <Section title={t("leveling.build.weaknesses")}>
              <Bullets c={props.c} list={b().weaknesses} icon="triangle-alert" tone="warning" />
            </Section>
          </Card>
        </If>
      </Column>
    </Columns>
  );
}

/** The build to choose: the game, the class, then its builds. */
function BuildPicker(props: { game: GameId }) {
  const cls = signal<string | null>(null);
  const own = () => builds()!.filter((b) => b.game === props.game);
  const classes = () => [...new Set(own().map((b) => b.class))];
  const chosenClass = () => (classes().includes(cls() ?? "") ? cls()! : classes()[0]!);
  return (
    <Card title={t("leveling.build.choose")} bodyClass="p-4 gap-4" testID="build-picker">
      <Text class="text-sm text-muted-foreground">{t("leveling.build.chooseHint")}</Text>
      <View class="flex-row flex-wrap items-center gap-3">
        <Segmented label={t("leveling.build.game")} items={[{ value: "poe1", label: "POE1" }, { value: "poe2", label: "POE2" }]} value={props.game} onChange={chooseAppGame} />
        <Segmented label={t("leveling.build.class")} items={classes().map((c) => ({ value: c, label: tr(c) }))} value={chosenClass()} onChange={(c) => cls.set(c)} />
      </View>
      <View class="gap-1">
        <Each of={own().filter((b) => b.class === chosenClass())} key={(b) => b.id}>
          {(b) => (
            <Row onPress={() => choose(props.game, { build: b().id, stage: null })} label={words(b().name)} class="gap-4 p-3" testID={`build-${b().id}`}>
              <GameArt game={b().game} name={b().icon} id={refs()![b().game].gems[b().icon]!.id} size={48} />
              <View class="flex-1 gap-1">
                <View class="flex-row flex-wrap items-center gap-2">
                  <Text class="font-display text-lg text-foreground">{words(b().name)}</Text>
                  <Badge label={tr(b().ascendancy)} tone="primary" />
                  <Badge label={b().patch} />
                </View>
                <Text class="text-sm text-muted-foreground">{words(b().suits)}</Text>
              </View>
              <Icon name="chevron-right" size="sm" tone="muted" />
            </Row>
          )}
        </Each>
      </View>
    </Card>
  );
}

/** The stage the player is at, by the log; null with none. */
const hereIn = (b: Build, w: Watched | undefined, campaign: Campaign): Stage | null => {
  const at = w?.progress.area;
  return at && w.game === b.game ? stageAt(b, w.progress.level ?? at.level, campaign.areas[at.id]?.act) : null;
};

const variantItems = () => VARIANTS.map((v) => ({ value: v, testID: `variant-${v}`, label: t(v === "start" ? "leveling.build.start" : "leveling.build.rich") }));

/** The guide's page: the build chosen, or the choice of one. */
export function BuildGuide(props: { w: Watched | undefined; campaign: Campaign; onArea?: (id: string) => void }) {
  effect(() => needArt(appGame()));
  return (
    <If when={builds() && refs()} else={<Spinner />}>
      <If when={buildOf(appGame())} else={<If when={builds()!.some((b) => b.game === appGame())} else={<Empty icon="file-text" title={t("leveling.build.none")} />}>{<BuildPicker game={appGame()} />}</If>}>
        {(b) => (
          <Each of={[b()]} key={(x) => x.id}>
            {(x) => <Shown build={x()} w={props.w} campaign={props.campaign} onArea={props.onArea} />}
          </Each>
        )}
      </If>
    </If>
  );
}

function Shown(props: { build: Build; w: Watched | undefined; campaign: Campaign; onArea?: (id: string) => void }) {
  const b = () => props.build;
  const c = (): Context => ({ build: b(), data: refs()![b().game], campaign: props.campaign, variant: kept()[b().game].variant, onArea: props.onArea });
  const here = computed(() => hereIn(b(), props.w, props.campaign)?.id ?? null);
  // the stage the player is at, until they choose another; going on to the next shows that one
  const picked = signal<string | null>(null);
  effect(() => {
    here();
    untracked(() => picked.set(null));
  });
  const stage = () => b().stages.find((s) => s.id === (picked() ?? here() ?? kept()[b().game].stage)) ?? b().stages[0]!;
  const pick = (id: string) => {
    picked.set(id);
    choose(b().game, { stage: id });
  };
  const brief = () => kept().brief;
  const ticked = () => kept().done.some((k) => k.startsWith(`${b().id}/`));
  return (
    <View class="gap-4" testID="build-guide">
      <Card bodyClass="gap-4 p-5">
        <View class="flex-row items-start gap-4">
          <GameArt game={b().game} name={b().icon} id={c().data.gems[b().icon]!.id} size={64} />
          <View class="flex-1 gap-1.5">
            <Text class="font-display text-2xl text-foreground" testID="build-name">
              {words(b().name)}
            </Text>
            <View class="flex-row flex-wrap items-center gap-1.5">
              <Badge label={`${tr(b().class)} · ${tr(b().ascendancy)}`} tone="primary" />
              <Badge label={t("leveling.build.checked", { patch: b().patch, date: b().checked })} />
            </View>
            <BuildText c={c()} text={b().summary} />
          </View>
          <Button label={t("leveling.build.other")} icon="chevron-left" size="sm" variant="ghost" testID="build-other" onPress={() => choose(b().game, { build: null, stage: null })} />
        </View>
        <If when={b().game === "poe2" && isTencent(marketRealm("poe2"))}>
          <View class="flex-row items-start gap-2" testID="build-tencent">
            <Icon name="triangle-alert" size="sm" tone="warning" />
            <Text class="flex-1 text-sm text-warning">{t("leveling.build.tencent", { patch: b().patch })}</Text>
          </View>
        </If>
        <View class="flex-row flex-wrap items-center gap-3">
          <Segmented label={t("leveling.build.variant")} items={variantItems()} value={c().variant} onChange={(v) => choose(b().game, { variant: v })} />
          <Segmented
            label={t("leveling.build.show")}
            items={[{ value: "full", label: t("leveling.build.full"), testID: "show-full" }, { value: "brief", label: t("leveling.build.brief"), testID: "show-brief" }]}
            value={brief() ? "brief" : "full"}
            onChange={(v) => keep({ brief: v === "brief" })}
          />
          <BuildText c={c()} text={b().variants[c().variant]} class="flex-1 text-sm text-muted-foreground" />
          <If when={ticked()}>
            <Button label={t("leveling.build.again")} icon="rotate-ccw" size="sm" variant="ghost" onPress={() => untickAll(b())} />
          </If>
        </View>
      </Card>
      <Segmented
        label={t("leveling.build.stages")}
        items={b().stages.map((s) => ({ value: s.id, label: words(s.name), testID: `stage-${s.id}`, icon: s.id === here() ? ("map-pin" as const) : undefined }))}
        value={stage().id}
        onChange={pick}
      />
      <View class="gap-1">
        <View class="flex-row flex-wrap items-center gap-2">
          <Text class="font-display text-xl text-foreground">{words(stage().name)}</Text>
          <Badge label={t("leveling.build.levels", { from: stage().from, to: stage().to })} />
          <If when={stage().id === here()}>
            <Badge label={t("leveling.build.here")} icon="map-pin" tone="primary" />
          </If>
        </View>
        <BuildText c={c()} text={stage().goal} class="text-sm text-muted-foreground" />
      </View>
      <StageCards c={c()} stage={stage()} brief={brief()} />
      <Text class="font-display text-xl text-foreground">{t("leveling.build.about")}</Text>
      <About c={c()} brief={brief()} />
      <Card title={t("leveling.build.unverified")} bodyClass="p-4" testID="build-unverified">
        <Bullets c={c()} list={b().unverified} icon="triangle-alert" tone="warning" />
      </Card>
    </View>
  );
}

/** Beside the campaign: what the build chosen wants in the area shown and in this stage, and the way to its guide. */
export function BuildNow(props: { w: Watched; campaign: Campaign; area: string | undefined; onArea: (id: string) => void }) {
  effect(() => needArt(props.campaign.game));
  const b = () => (refs() ? buildOf(props.campaign.game) : undefined);
  return (
    <Card title={t("leveling.build.title")} bodyClass="p-4 gap-3" testID="build-now">
      <If
        when={b()}
        else={
          <>
            <Text class="text-sm text-muted-foreground">{t("leveling.build.nowHint")}</Text>
            <View class="flex-row">
              <Button label={t("leveling.build.choose")} size="sm" onPress={() => keep({ view: "guide" })} />
            </View>
          </>
        }
      >
        {(x) => {
          const c = (): Context => ({ build: x(), data: refs()![x().game], campaign: props.campaign, variant: kept()[x().game].variant, onArea: props.onArea });
          const stage = () => hereIn(x(), props.w, props.campaign) ?? x().stages[0]!;
          const actOf = () => (props.area ? props.campaign.areas[props.area]?.act : undefined);
          // the area shown may be another act's than the player's
          const areaStage = () => (actOf() ? x().stages.find((s) => s.acts.includes(actOf()!) && stepsIn(s, c().variant, props.area!).length) : undefined);
          const main = () => shownIn(stage().links, c().variant)[0]!;
          return (
            <>
              <View class="gap-1">
                <Text class="text-sm font-semibold text-foreground">{`${words(x().name)} · ${words(stage().name)}`}</Text>
                <BuildText c={c()} text={stage().goal} class="text-sm text-muted-foreground" />
              </View>
              <If when={areaStage()}>{(s) => <Steps c={c()} stage={s()} only={props.area} />}</If>
              <View class="flex-row flex-wrap items-center gap-1">
                <Each of={main().gems} key={(n) => n}>{(n) => <GemTile c={c()} name={n()} />}</Each>
              </View>
              <View class="flex-row">
                <Button label={t("leveling.build.open")} size="sm" testID="build-open" onPress={() => keep({ view: "guide" })} />
              </View>
            </>
          );
        }}
      </If>
    </Card>
  );
}
