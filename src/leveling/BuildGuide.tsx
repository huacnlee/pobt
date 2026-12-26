// The build guide: a build chosen by game and class, its variant (a league's start, or with currency), then the whole of
// it from the first area to maps, stage by stage, the one the player is at first. The page is in layers for both of its
// readers: at the top what to do next and why; the whole setup on one screen, to copy, is a press away; every word of
// the game explains itself as the pointer rests. Beside the campaign, `BuildNow` says what the build does in the act the
// player is in.
import { Clipboard, computed, effect, type JSX, openUrl, signal, Text, untracked, View } from "nsh";
import { t } from "nsh/i18n";
import { appGame, chooseAppGame } from "../app-settings";
import { GameArt, needArt } from "../editor/art";
import { tr } from "../editor/i18n";
import { Badge, Button, Card, Checkbox, Empty, Framed, HoverCard, Icon, type IconName, Row, Rule, Segmented, Spinner, toast } from "../ui";
import { baseSearch, type Build, type Gear, gearSearch, type LinkGroup, type Sample, saysLevels, saysPassives, shownIn, type Stage, stageAt, type Step, stepsIn, uniqueSearch, treeOf, variantIn, VARIANTS, type Words } from "./core/builds";
import type { Campaign } from "./core/campaign";
import { ascendIn, authorsOf, goalsOf, goneGems, linksOf, linksText, mainLink, newGems, pobCode, pobXml, readyOf, sheetOf, type TargetKey, targetsOf } from "./core/guide-page";
import { askedStage, buildOf, builds, buy, choose, gameName, keep, kept, notCheckedFor, refs, stepKey, tick, tradeUrl, untickAll } from "./build-choice";
import { type Context, GemCard, gemName, ItemTile, Lines, PassiveTile, plain, Rich, Sheet, Sockets, sourceOf, TreeArt, TreePicture, words } from "./build-parts";
import type { GameId, Watched } from "./store";

// ---- the page's frame

/** A part of the page: a title in the display face, what it is in a line, no box around it. */
function Part(props: { title: string; hint?: string; testID?: string; children: JSX.Element }) {
  return (
    <View class="gap-3" testID={props.testID}>
      <View class="flex-row flex-wrap items-baseline gap-x-3">
        <Text class="font-display text-lg text-primary">{props.title}</Text>
        <If when={props.hint}>
          <Text class="text-sm text-muted-foreground">{props.hint}</Text>
        </If>
      </View>
      {props.children}
    </View>
  );
}

const Columns = (props: { children: JSX.Element }) => <View class="flex-row flex-wrap items-start gap-x-8 gap-y-6">{props.children}</View>;
const Column = (props: { children: JSX.Element }) => <View class="min-w-96 flex-1 gap-6">{props.children}</View>;

async function copy(text: string) {
  await Clipboard.writeText(text);
  toast(t("leveling.build.copied"));
}

/** The guide as a Path of Building code, every stage a loadout in it, `s` the one open. */
const codeOf = (c: Context, s: Stage) => pobCode(pobXml(c.build, c.data, c.variant, s, (x) => words(x.name)));

/** A stage's gear in lines, each with its search on the trade site. */
async function gearText(c: Context, s: Stage): Promise<string | null> {
  const level = s.acts.length ? s.to : null;
  const lines: string[] = [];
  for (const g of shownIn(s.gear, c.variant)) {
    lines.push(`${words(g.slot)}: ${plain(c, g.want)}`);
    const wanted = [
      ...(g.uniques ?? []).map((n) => ({ name: gameName(c.build.game, n, "unique"), query: uniqueSearch(c.data, n) as object })),
      ...(g.bases ?? []).map((n) => ({ name: gameName(c.build.game, n, "base"), query: baseSearch(n) as object })),
      ...(g.search ? [{ name: words(g.slot), query: gearSearch(c.data, g.search, level) as object }] : []),
    ];
    for (const w of wanted) {
      const url = await tradeUrl(c.build.game, w.query);
      if (!url) return null;
      lines.push(`  ${w.name}: ${url}`);
    }
  }
  return lines.join("\n");
}

// ---- a stage

/** A link's row: its sockets, what it is for, and where its new gems come from. */
function LinkRow(props: { c: Context; link: LinkGroup; fresh: string[] }) {
  const mine = () => props.link.gems.filter((g) => props.fresh.includes(g));
  return (
    <View class="gap-2 border-b border-border pb-4" testID="build-link">
      <View class="flex-row flex-wrap items-center gap-2">
        <If when={props.link.set}>{(n) => <Badge label={t("leveling.build.set", { n: n() })} tone="primary" />}</If>
        <Rich c={props.c} text={props.link.role} class="text-sm font-medium text-foreground" />
        <If when={props.link.optional}>
          <Badge label={t("leveling.build.optional")} />
        </If>
      </View>
      <Sockets c={props.c} link={props.link} fresh={props.fresh} />
      <Each of={mine()} key={(n) => n}>
        {(n) => <Text class="text-xs text-muted-foreground">{`${gemName(props.c, n())}: ${sourceOf(props.c, n())}`}</Text>}
      </Each>
    </View>
  );
}

function GearRow(props: { c: Context; gear: Gear; level: number | null }) {
  const items = () => [...(props.gear.uniques ?? []).map((name) => ({ name, unique: true })), ...(props.gear.bases ?? []).map((name) => ({ name, unique: false }))];
  return (
    <View class="gap-2 border-b border-border pb-3" testID="build-gear">
      <View class="flex-row items-start gap-3">
        <View class="flex-1 gap-0.5">
          <Text class="text-sm font-semibold text-foreground">{words(props.gear.slot)}</Text>
          <Rich c={props.c} text={props.gear.want} />
        </View>
        <If when={props.gear.search}>
          {(s) => <Button label={t("leveling.build.search")} icon="shopping-cart" size="sm" onPress={() => void buy(props.c.build.game, gearSearch(props.c.data, s(), props.level))} />}
        </If>
      </View>
      <If when={items().length}>
        <View class="flex-row flex-wrap gap-2">
          <Each of={items()} key={(i) => i.name}>{(i) => <ItemTile c={props.c} name={i().name} unique={i().unique} />}</Each>
        </View>
      </If>
      <If when={props.gear.when}>
        {(w) => (
          <View class="flex-row items-start gap-2">
            <Text class="text-sm font-medium text-muted-foreground">{t("leveling.build.change")}</Text>
            <View class="flex-1">
              <Rich c={props.c} text={w()} class="text-sm text-foreground" />
            </View>
          </View>
        )}
      </If>
      <If when={props.gear.instead}>
        {(w) => (
          <View class="flex-row items-start gap-2">
            <Text class="text-sm font-medium text-muted-foreground">{t("leveling.build.instead")}</Text>
            <View class="flex-1">
              <Rich c={props.c} text={w()} class="text-sm text-muted-foreground" />
            </View>
          </View>
        )}
      </If>
    </View>
  );
}

function Steps(props: { c: Context; stage: Stage; list: Step[] }) {
  return (
    <View class="gap-2">
      <Each of={props.list} key={(s) => s.id}>
        {(s) => {
          const key = () => stepKey(props.c.build, props.stage.id, s().id);
          const done = () => kept().done.includes(key());
          return (
            <View class="flex-row items-start gap-2.5">
              <View class="pt-0.5">
                <Checkbox hideLabel label={plain(props.c, s().text)} checked={done()} onChange={(on) => tick(key(), on)} />
              </View>
              <View class="flex-1" classList={{ "opacity-50": done() }}>
                <Rich c={props.c} text={s().text} />
              </View>
            </View>
          );
        }}
      </Each>
    </View>
  );
}

function Ascend(props: { c: Context; list: Build["ascend"] }) {
  return (
    <View class="gap-4">
      <Each of={props.list}>
        {(a) => (
          <View class="gap-1">
            <Rich c={props.c} text={a().when} class="text-sm font-medium text-muted-foreground" />
            <View class="flex-row flex-wrap gap-2">
              <Each of={a().names} key={(n) => n}>{(n) => <PassiveTile c={props.c} name={n()} />}</Each>
            </View>
            <Rich c={props.c} text={a().why} />
          </View>
        )}
      </Each>
    </View>
  );
}

const targetName = (k: TargetKey): string => {
  if (k === "fire") return t("leveling.build.fire");
  if (k === "cold") return t("leveling.build.cold");
  if (k === "lightning") return t("leveling.build.lightning");
  if (k === "chaos") return t("leveling.build.chaos");
  if (k === "life") return t("leveling.build.life");
  if (k === "energyShield") return t("leveling.build.energyShield");
  if (k === "suppress") return t("leveling.build.suppress");
  if (k === "mana") return t("leveling.build.mana");
  if (k === "manaUses") return t("leveling.build.manaUses");
  if (k === "accuracyOverLife") return t("leveling.build.accuracyOverLife");
  return t("leveling.build.dps");
};

/** A character as its author shared it, to compare one's own with. */
function SampleRow(props: { c: Context; sample: Sample }) {
  const x = () => props.sample;
  const n = (v: number) => v.toLocaleString("en-US");
  return (
    <View class="gap-1 border-t border-border pt-3" testID="build-sample">
      <View class="flex-row flex-wrap items-center gap-2">
        <Text class="text-sm font-semibold text-foreground">{t("leveling.build.sample")}</Text>
        <Button label={x().by} icon="external-link" size="sm" variant="ghost" onPress={() => openUrl(x().link)} />
      </View>
      <Text class="text-sm text-foreground">{t("leveling.build.sampleAt", { level: x().level, life: n(x().life), dps: n(x().dps.value), pob: x().dps.pob })}</Text>
      <Rich c={props.c} text={x().note} class="text-sm text-muted-foreground" />
    </View>
  );
}

function StageBody(props: { c: Context; stage: Stage; width: number }) {
  const v = () => props.c.variant;
  const s = () => props.stage;
  const fresh = () => newGems(props.c.build, s(), v());
  const gone = () => goneGems(props.c.build, s(), v());
  const passives = () => goalsOf(props.c.build, props.c.data, s(), v());
  const ready = () => readyOf(s());
  const note = () => s().tree && treeOf(s().tree!).note;
  const targets = () => targetsOf(s().targets);
  return (
    <View class="gap-7">
      <If when={saysPassives(props.c.build)}>
        <TreePicture c={props.c} stage={s()} width={Math.max(320, props.width)} tall={340} />
      </If>
      <View class="flex-row items-center gap-3 border-l-2 border-primary pl-4">
        <Icon name="trending-up" tone="primary" />
        <View class="flex-1 gap-0.5">
          <Text class="text-xs text-muted-foreground">{t("leveling.build.spike")}</Text>
          <Rich c={props.c} text={s().spike} class="text-base text-foreground" />
        </View>
      </View>
      <Columns>
        <Column>
          <If when={s().steps.length}>
            <Part title={t("leveling.build.steps")} testID="build-steps">
              <Steps c={props.c} stage={s()} list={shownIn(s().steps, v())} />
            </Part>
          </If>
          <Part title={t("leveling.build.links")} hint={t("leveling.build.linksHint")} testID="build-links">
            <View class="gap-4">
              <Each of={linksOf(s(), v())}>{(l) => <LinkRow c={props.c} link={l()} fresh={fresh()} />}</Each>
              <If when={gone().length}>
                <Text class="text-sm text-muted-foreground">{t("leveling.build.gone", { names: gone().map((n) => gemName(props.c, n)).join(", ") })}</Text>
              </If>
            </View>
          </Part>
        </Column>
        <Column>
          <Part title={t("leveling.build.gear")}>
            <Sheet c={props.c} rows={sheetOf(props.c.build, props.c.data, s(), v())} />
            <View class="gap-3">
              <Each of={shownIn(s().gear, v())}>{(g) => <GearRow c={props.c} gear={g()} level={s().acts.length ? s().to : null} />}</Each>
            </View>
          </Part>
          <Part title={t("leveling.build.passives")} hint={saysPassives(props.c.build) ? t("leveling.build.passivesHint") : undefined} testID="build-passives">
            <If when={!saysPassives(props.c.build)}>
              <View class="flex-row flex-wrap items-center gap-1" testID="build-no-passives">
                <Text class="text-sm text-muted-foreground">{t("leveling.build.noPassives")}</Text>
                <Button label={t("leveling.build.original")} icon="external-link" size="sm" variant="ghost" onPress={() => openUrl(props.c.build.credits[0]!.link)} />
              </View>
            </If>
            <If when={note()}>{(n) => <Rich c={props.c} text={n()} class="text-sm text-muted-foreground" />}</If>
            <Each of={passives()}>
              {(p) => (
                <View class="gap-1">
                  <View class="flex-row flex-wrap gap-x-3 gap-y-1">
                    <Each of={p().names} key={(n) => n}>{(n) => <PassiveTile c={props.c} name={n()} />}</Each>
                  </View>
                  <Rich c={props.c} text={p().why} class="text-sm text-muted-foreground" />
                  <Each of={p().masteries ?? []}>
                    {(m) => (
                      <View class="flex-row items-start gap-2">
                        <Badge label={t("leveling.build.mastery")} />
                        <View class="flex-1">
                          <Rich c={props.c} text={m().text} class="text-sm text-foreground" />
                        </View>
                      </View>
                    )}
                  </Each>
                  <If when={p().drop?.length}>
                    <View class="flex-row flex-wrap items-center gap-x-3 gap-y-1">
                      <Text class="text-sm font-medium text-muted-foreground">{t("leveling.build.refund")}</Text>
                      <Each of={p().drop ?? []} key={(n) => n}>{(n) => <PassiveTile c={props.c} name={n()} />}</Each>
                    </View>
                  </If>
                </View>
              )}
            </Each>
            <If when={ascendIn(props.c.build, s()).length}>
              <Ascend c={props.c} list={ascendIn(props.c.build, s())} />
            </If>
          </Part>
        </Column>
      </Columns>
      <Columns>
        <Column>
          <If when={ready()}>
            {(r) => (
              <Part title={t("leveling.build.ready")} testID="build-ready">
                <If when={r().before}>{(w) => <Rich c={props.c} text={w()} class="text-sm font-medium text-foreground" />}</If>
                <Lines c={props.c} list={shownIn(r().have, v()).map((h) => h.text)} icon="shield" tone="primary" />
                <If when={targets().length}>
                  <View class="flex-row flex-wrap items-center gap-1.5">
                    <Each of={targets()} key={(x) => x.key}>{(x) => <Badge label={`${targetName(x().key)} ${x().value}`.trim()} tone="primary" />}</Each>
                    <Rich c={props.c} text={s().targets!.source} class="text-xs text-muted-foreground" />
                  </View>
                </If>
              </Part>
            )}
          </If>
          <If when={s().sample}>{(x) => <SampleRow c={props.c} sample={x()} />}</If>
        </Column>
        <Column>
          <If when={s().wrong?.length}>
            <Part title={t("leveling.build.wrong")} testID="build-wrong">
              <Each of={shownIn(s().wrong ?? [], v())}>
                {(w) => (
                  <View class="flex-row items-start gap-2.5">
                    <View class="mt-1">
                      <Icon name="triangle-alert" size="sm" tone="warning" />
                    </View>
                    <View class="flex-1 gap-0.5">
                      <If when={w().kills}>
                        <View class="flex-row">
                          <Badge label={t("leveling.build.kills")} tone="warning" />
                        </View>
                      </If>
                      <Rich c={props.c} text={w().problem} class="text-sm font-medium text-foreground" />
                      <Rich c={props.c} text={w().fix} />
                    </View>
                  </View>
                )}
              </Each>
            </Part>
          </If>
        </Column>
      </Columns>
      <If when={s() === props.c.build.stages.at(-1) ? props.c.build.next : undefined}>
        {(n) => (
          <View class="flex-row flex-wrap items-center gap-1" testID="build-after">
            <Text class="text-sm text-muted-foreground">{t("leveling.build.after", { author: n().author })}</Text>
            <Button label={n().title} icon="external-link" size="sm" variant="ghost" onPress={() => openUrl(n().link)} />
          </View>
        )}
      </If>
    </View>
  );
}

// ---- the whole setup on one screen

/** Every link, place and passive of the stage without a word around them, and all of it to copy. */
function Setup(props: { c: Context; stage: Stage }) {
  const v = () => props.c.variant;
  const names = () => shownIn(props.stage.passives, v()).flatMap((p) => p.names);
  return (
    <Card title={t("leveling.build.setup", { stage: words(props.stage.name) })} bodyClass="gap-4 p-4" testID="build-setup">
      <View class="flex-row flex-wrap items-center gap-2">
        <Button label={t("leveling.build.copyCode")} icon="copy" size="sm" testID="copy-code" onPress={() => void copy(codeOf(props.c, props.stage))} />
        <Button label={t("leveling.build.copyLinks")} icon="copy" size="sm" testID="copy-links" onPress={() => void copy(linksText(props.stage, v(), (n) => gemName(props.c, n)))} />
        <Button label={t("leveling.build.copyGear")} icon="copy" size="sm" testID="copy-gear" onPress={() => void gearText(props.c, props.stage).then((x) => (x ? copy(x) : undefined))} />
        <Text class="text-xs text-muted-foreground">{t("leveling.build.copyHint")}</Text>
      </View>
      <View class="flex-row flex-wrap items-start gap-6">
        <View class="min-w-96 flex-1 gap-2">
          <Each of={linksOf(props.stage, v())}>{(l) => <SmallLink c={props.c} link={l()} />}</Each>
        </View>
        <Sheet c={props.c} rows={sheetOf(props.c.build, props.c.data, props.stage, v())} />
      </View>
      <View class="flex-row flex-wrap gap-x-3 gap-y-1">
        <Each of={names()} key={(n) => n}>{(n) => <PassiveTile c={props.c} name={n()} />}</Each>
      </View>
    </Card>
  );
}

function SmallLink(props: { c: Context; link: LinkGroup }) {
  return (
    <View class="min-h-9 flex-row flex-wrap items-center gap-x-2.5 gap-y-1">
      <If when={props.link.set}>{(n) => <Text class="w-4 text-center font-mono text-xs text-primary">{String(n())}</Text>}</If>
      <Each of={props.link.gems} key={(n) => n}>
        {(n, i) => (
          <HoverCard content={() => <GemCard c={props.c} name={n()} />}>
            <View class="flex-row items-center gap-1.5">
              <GameArt game={props.c.build.game} name={n()} id={props.c.data.gems[n()]!.id} size={30} />
              <Text class={`text-sm ${i() === 0 ? "font-semibold text-foreground" : "text-muted-foreground"}`}>{gemName(props.c, n())}</Text>
            </View>
          </HoverCard>
        )}
      </Each>
    </View>
  );
}

// ---- the build itself

/** What is pressed: a key for each skill, in the order pressed, by what is in front of the player. */
function KeyBar(props: { c: Context }) {
  return (
    <View class="gap-3" testID="build-rotation">
      <Each of={props.c.build.rotation}>
        {(r) => (
          <View class="flex-row flex-wrap items-center gap-x-5 gap-y-2 border-b border-border pb-3">
            <Text class="w-20 text-sm font-semibold text-foreground">{words(r().when)}</Text>
            <View class="flex-row items-center gap-1.5">
              <Each of={r().gems}>
                {(n, i) => (
                  <>
                    <If when={i() > 0}>
                      <Icon name="chevron-right" size="sm" tone="trim" />
                    </If>
                    <HoverCard content={() => <GemCard c={props.c} name={n()} />}>
                      <View class="size-14 items-center justify-center rounded-(--radius) border border-b-4 border-trim-hi bg-background">
                        <GameArt game={props.c.build.game} name={n()} id={props.c.data.gems[n()]!.id} size={42} />
                      </View>
                    </HoverCard>
                  </>
                )}
              </Each>
            </View>
            <View class="min-w-64 flex-1">
              <Rich c={props.c} text={r().how} />
            </View>
          </View>
        )}
      </Each>
    </View>
  );
}

/** The two variants beside each other, the one shown lit. */
function Compare(props: { c: Context }) {
  return (
    <View testID="build-compare">
      <View class="flex-row gap-3 pb-2">
        <Text class="w-28 text-xs text-muted-foreground"> </Text>
        <Each of={VARIANTS} key={(v) => v}>
          {(v) => <Text class={`flex-1 text-sm font-semibold ${props.c.variant === v() ? "text-primary" : "text-muted-foreground"}`}>{variantName(v())}</Text>}
        </Each>
      </View>
      <Each of={props.c.build.compare ?? []}>
        {(r) => (
          <View class="flex-row gap-3 border-t border-border py-2">
            <Text class="w-28 text-sm font-medium text-muted-foreground">{words(r().what)}</Text>
            <Each of={VARIANTS} key={(v) => v}>
              {(v) => (
                <View class="flex-1" classList={{ "opacity-60": props.c.variant !== v() }}>
                  <Rich c={props.c} text={r()[v()]} />
                </View>
              )}
            </Each>
          </View>
        )}
      </Each>
    </View>
  );
}

/** Whose guides this one is made from, each with a way to the original. */
function Credits(props: { c: Context }) {
  return (
    <Part title={t("leveling.build.credits")} testID="build-credits">
      <Each of={props.c.build.credits} key={(x) => x.link}>
        {(x) => (
          <View class="gap-0.5">
            <View class="flex-row flex-wrap items-center gap-2">
              <Text class="text-sm font-semibold text-foreground">{x().author}</Text>
              <Button label={x().title} icon="external-link" size="sm" variant="ghost" onPress={() => openUrl(x().link)} />
            </View>
            <If when={x().note}>{(n) => <Rich c={props.c} text={n()} class="text-sm text-muted-foreground" />}</If>
          </View>
        )}
      </Each>
    </Part>
  );
}

function About(props: { c: Context }) {
  const b = () => props.c.build;
  return (
    <View class="gap-7">
      <Part title={t("leveling.build.rotation")}>
        <KeyBar c={props.c} />
      </Part>
      <If when={b().variants.rich}>
        <Part title={t("leveling.build.compare")}>
          <Compare c={props.c} />
        </Part>
      </If>
      <Columns>
        <Column>
          <Part title={t("leveling.build.why")}>
            <Each of={b().why}>
              {(w) => (
                <View class="gap-0.5">
                  <Rich c={props.c} text={w().what} class="text-sm font-semibold text-foreground" />
                  <Rich c={props.c} text={w().because} />
                </View>
              )}
            </Each>
          </Part>
          <Part title={t("leveling.build.mechanics")}>
            <Lines c={props.c} list={b().mechanics} icon="info" tone="muted" />
          </Part>
        </Column>
        <Column>
          <Part title={t("leveling.build.first")} testID="build-first">
            <Each of={shownIn(b().first, props.c.variant)}>
              {(f, i) => (
                <View class="flex-row items-start gap-3">
                  <Text class="w-6 text-right font-display text-lg text-primary">{String(i() + 1)}</Text>
                  <View class="flex-1 pt-1">
                    <Rich c={props.c} text={f().text} />
                  </View>
                </View>
              )}
            </Each>
          </Part>
          <Part title={t("leveling.build.judge")}>
            <Rich c={props.c} text={b().suits} />
            <Lines c={props.c} list={b().strengths} icon="check" tone="up" />
            <Lines c={props.c} list={b().weaknesses} icon="triangle-alert" tone="warning" />
          </Part>
        </Column>
      </Columns>
      <Credits c={props.c} />
      <Part title={t("leveling.build.unverified")} testID="build-unverified">
        <Lines c={props.c} list={b().unverified} icon="triangle-alert" tone="warning" />
      </Part>
    </View>
  );
}

// ---- its choice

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
              <GameArt game={b().game} name={b().icon} id={refs()![b().game].gems[b().icon]!.id} size={64} />
              <View class="flex-1 gap-1">
                <View class="flex-row flex-wrap items-center gap-2">
                  <Text class="font-display text-lg text-foreground">{words(b().name)}</Text>
                  <Badge label={props.game === "poe1" ? "POE1" : "POE2"} tone="primary" />
                  <Badge label={tr(b().ascendancy)} />
                  <Badge label={b().patch} />
                  <If when={notCheckedFor(b())}>{(p) => <Badge label={t("leveling.build.behind", { patch: p() })} tone="warning" />}</If>
                </View>
                <Text class="text-sm text-foreground">{words(b().promise)}</Text>
                <Text class="text-sm text-muted-foreground">{words(b().suits)}</Text>
                <Text class="text-xs text-muted-foreground">{t("leveling.build.credit", { authors: authorsOf(b()).join(", ") })}</Text>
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

const variantName = (v: (typeof VARIANTS)[number]) => t(v === "start" ? "leveling.build.start" : "leveling.build.rich");
const variantItems = () => VARIANTS.map((v) => ({ value: v, testID: `variant-${v}`, label: variantName(v) }));

// ---- the page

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

const FACTS: { key: keyof Build["facts"]; icon: IconName }[] = [
  { key: "difficulty", icon: "gauge" },
  { key: "cost", icon: "wallet" },
  { key: "online", icon: "trending-up" },
];
const factName = (k: keyof Build["facts"]) => t(k === "difficulty" ? "leveling.build.difficulty" : k === "cost" ? "leveling.build.cost" : "leveling.build.online");

/** The page's head: the ascendancy's art, the build's name and promise, its main skills, what it asks for. */
function Head(props: { c: Context }) {
  const b = () => props.c.build;
  // those the build ends with: a chapter's own way to play may be of a skill long gone
  const skills = () => {
    const last = new Set(b().stages.at(-1)!.links.flatMap((l) => l.gems));
    return [...new Set(b().rotation.flatMap((r) => r.gems))].filter((n) => last.has(n));
  };
  const facts = () => FACTS.map((f) => ({ ...f, text: b().facts[f.key] as Words }));
  return (
    <Framed>
      <View class="flex-row flex-wrap items-center gap-x-8 gap-y-4 p-6">
        <TreeArt c={props.c} icon={`Classes${b().ascendancy}`} name={tr(b().ascendancy)} size={216} />
        <View class="min-w-96 flex-1 gap-3">
          <View class="flex-row flex-wrap items-center gap-1.5">
            <Badge label={b().game === "poe1" ? "POE1" : "POE2"} tone="primary" />
            <Badge label={`${tr(b().class)} · ${tr(b().ascendancy)}`} tone="primary" />
            <Badge label={t("leveling.build.checked", { patch: b().patch, date: b().checked })} />
            <If when={notCheckedFor(b())}>{(p) => <Badge label={t("leveling.build.behind", { patch: p() })} tone="warning" />}</If>
          </View>
          <Text class="font-display text-4xl text-foreground" testID="build-name">
            {words(b().name)}
          </Text>
          <View class="flex-row flex-wrap items-center gap-1" testID="build-credit">
            <Text class="text-sm text-muted-foreground">{t("leveling.build.credit", { authors: authorsOf(b()).join(", ") })}</Text>
            <Button label={t("leveling.build.original")} icon="external-link" size="sm" variant="ghost" onPress={() => openUrl(b().credits[0]!.link)} />
          </View>
          <Rich c={props.c} text={b().promise} class="text-lg text-primary" size={28} />
          <Rich c={props.c} text={b().summary} class="text-sm text-foreground" size={26} />
          <View class="flex-row items-center gap-3">
            <Each of={skills()} key={(n) => n}>
              {(n) => (
                <HoverCard content={() => <GemCard c={props.c} name={n()} />}>
                  <GameArt game={b().game} name={n()} id={props.c.data.gems[n()]!.id} size={56} />
                </HoverCard>
              )}
            </Each>
          </View>
        </View>
      </View>
      <View class="flex-row flex-wrap gap-x-8 gap-y-3 border-t border-trim/50 px-6 py-4">
        <Each of={facts()} key={(f) => f.key}>
          {(f) => (
            <View class="min-w-60 flex-1 flex-row items-start gap-2.5">
              <View class="mt-0.5">
                <Icon name={f().icon} size="sm" tone="primary" />
              </View>
              <View class="flex-1">
                <Text class="text-xs text-muted-foreground">{factName(f().key)}</Text>
                <Rich c={props.c} text={f().text} />
              </View>
            </View>
          )}
        </Each>
      </View>
    </Framed>
  );
}

/** The one thing to do next: the first step of the stage not ticked, and why; with none left, the next stage. */
function Next(props: { c: Context; stage: Stage; onStage: (id: string) => void }) {
  const step = () => shownIn(props.stage.steps, props.c.variant).find((s) => !kept().done.includes(stepKey(props.c.build, props.stage.id, s.id)));
  const after = () => props.c.build.stages[props.c.build.stages.indexOf(props.stage) + 1];
  return (
    <View class="flex-row items-center gap-4 rounded-(--radius) border border-primary bg-card p-4" testID="build-next">
      <GameArt game={props.c.build.game} name={mainLink(props.stage, props.c.variant).gems[0]!} id={props.c.data.gems[mainLink(props.stage, props.c.variant).gems[0]!]!.id} size={48} />
      <View class="flex-1 gap-1">
        <Text class="text-xs font-semibold text-primary">{t("leveling.build.next")}</Text>
        <If when={step()} else={<Text class="text-base text-foreground">{t("leveling.build.stageDone")}</Text>}>
          {(s) => (
            <Each of={[s()]} key={(x) => x.id}>
              {(x) => <Rich c={props.c} text={x().text} class="text-base text-foreground" size={26} />}
            </Each>
          )}
        </If>
        <Rich c={props.c} text={props.stage.goal} class="text-sm text-muted-foreground" />
      </View>
      <If
        when={step()}
        else={<If when={after()}>{(n) => <Button label={t("leveling.build.go", { stage: words(n().name) })} variant="primary" onPress={() => props.onStage(n().id)} />}</If>}
      >
        {(s) => <Button label={t("leveling.build.done")} icon="check" variant="primary" testID="next-done" onPress={() => tick(stepKey(props.c.build, props.stage.id, s().id), true)} />}
      </If>
    </View>
  );
}

function Shown(props: { build: Build; w: Watched | undefined; campaign: Campaign; onArea?: (id: string) => void }) {
  const b = () => props.build;
  const c = (): Context => ({ build: b(), data: refs()![b().game], campaign: props.campaign, variant: variantIn(b(), kept()[b().game].variant), onArea: props.onArea });
  const here = computed(() => hereIn(b(), props.w, props.campaign)?.id ?? null);
  // the stage the player is at, until they choose another (or one was asked for as the page opened); going on to the
  // next shows that one
  let first = true;
  effect(() => {
    here();
    untracked(() => {
      if (!first) askedStage.set(null);
      first = false;
    });
  });
  const stage = () => b().stages.find((s) => s.id === (askedStage() ?? here() ?? kept()[b().game].stage)) ?? b().stages[0]!;
  const pick = (id: string) => {
    askedStage.set(id);
    choose(b().game, { stage: id });
  };
  const ticked = () => kept().done.some((k) => k.startsWith(`${b().id}/`));
  const width = signal(900);
  return (
    <View class="gap-6" testID="build-guide" onLayout={(e) => width.set(Math.floor(e.bounds.size.width))}>
      <Head c={c()} />
      <View class="flex-row flex-wrap items-center gap-3">
        <If when={b().variants.rich}>
          <Segmented label={t("leveling.build.variant")} items={variantItems()} value={c().variant} onChange={(v) => choose(b().game, { variant: v })} />
        </If>
        <View class="min-w-60 flex-1">
          <Rich c={c()} text={b().variants[c().variant] ?? b().variants.start} class="text-sm text-muted-foreground" />
        </View>
        <Button label={t("leveling.build.whole")} icon="maximize" size="sm" selected={kept().brief} testID="show-setup" onPress={() => keep({ brief: !kept().brief })} />
        <If when={ticked()}>
          <Button label={t("leveling.build.again")} icon="rotate-ccw" size="sm" variant="ghost" onPress={() => untickAll(b())} />
        </If>
        <Button
          label={t("leveling.build.other")}
          icon="chevron-left"
          size="sm"
          variant="ghost"
          testID="build-other"
          onPress={() => {
            askedStage.set(null);
            choose(b().game, { build: null, stage: null });
          }}
        />
      </View>
      <Segmented
        label={t("leveling.build.stages")}
        items={b().stages.map((s) => ({ value: s.id, label: words(s.name), testID: `stage-${s.id}`, icon: s.id === here() ? ("map-pin" as const) : undefined }))}
        value={stage().id}
        onChange={pick}
      />
      <View class="flex-row flex-wrap items-center gap-2">
        <Text class="font-display text-2xl text-foreground">{words(stage().name)}</Text>
        <If when={saysLevels(stage()) || stage().when}>
          <Badge label={stage().when ? words(stage().when!) : t("leveling.build.levels", { from: stage().from, to: stage().to })} />
        </If>
        <If when={stage().id === here()}>
          <Badge label={t("leveling.build.here")} icon="map-pin" tone="primary" />
        </If>
      </View>
      <Next c={c()} stage={stage()} onStage={pick} />
      <If when={kept().brief}>
        <Setup c={c()} stage={stage()} />
      </If>
      <StageBody c={c()} stage={stage()} width={width()} />
      <Rule />
      <Text class="font-display text-2xl text-foreground">{t("leveling.build.about")}</Text>
      <About c={c()} />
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
          const c = (): Context => ({ build: x(), data: refs()![x().game], campaign: props.campaign, variant: variantIn(x(), kept()[x().game].variant), onArea: props.onArea });
          const stage = () => hereIn(x(), props.w, props.campaign) ?? x().stages[0]!;
          const actOf = () => (props.area ? props.campaign.areas[props.area]?.act : undefined);
          // the area shown may be another act's than the player's
          const areaStage = () => (actOf() ? x().stages.find((s) => s.acts.includes(actOf()!) && stepsIn(s, c().variant, props.area!).length) : undefined);
          return (
            <>
              <View class="gap-1">
                <Text class="text-sm font-semibold text-foreground">{`${words(x().name)} · ${words(stage().name)}`}</Text>
                <Rich c={c()} text={stage().goal} class="text-sm text-muted-foreground" />
              </View>
              <If when={areaStage()}>{(s) => <Steps c={c()} stage={s()} list={stepsIn(s(), c().variant, props.area!)} />}</If>
              <Sockets c={c()} link={mainLink(stage(), c().variant)} />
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
