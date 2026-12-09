// The Leveling tab (a main tab): the player's way through the campaign as the game's log tells it, as poenavi
// (buri34/poenavi) follows it. One tab a log of the game chosen in the title bar (POE1 · 腾讯服); in it, where the
// player is now (the area, its level, the experience it gives the character), the run (its time, each act's, against
// the best run, its deaths), the act's route, the gems of the build open in POB and where the campaign gives them
// (Path of Exile 1), and the runs before. Every name is the language's, Tencent's in Simplified Chinese.
import { computed, type JSX, resource, signal, Text, View } from "nsh";
import { Pob } from "pobt/native";
import { createNavStack, NavStack } from "nsh/base";
import { t } from "nsh/i18n";
import { Badge, type BadgeTone, Button, Card, Empty, Icon, IconButton, Popover, Row, Segmented, Spinner, Tabs, toast } from "../ui";
import { tx } from "../market/data/i18n";
import { Page } from "../market/ui/Page";
import { appGame, openTab } from "../app-settings";
import { language } from "../editor/i18n";
import { CopyName } from "../editor/copy";
import { build, pob, service, type Summary } from "../editor/session";
import { type Campaign, type Lang, nameIn } from "./core/campaign";
import { type BuildGem, gameIdOf, type GemSource, gemSources } from "./core/gems";
import { actTimes, bestRun, IDLE, played, type Run } from "./core/progress";
import { xpMultiplier, xpRating } from "./core/xp";
import { addLog, campaigns, guides, isAdded, now, removeLog, searched, startLeveling, type Watched, watched } from "./store";
import { followVoice, GuideCard, hereOf, LevelingSwitches, MapCard, NoteCard, Overlay } from "./Guide";
import { loadLevelingSettings } from "./settings";

const lang = (): Lang => (language() ?? "en") as Lang;

/** A time taken, `1:02:03` (or `2:03` under an hour). */
function duration(ms: number): string {
  const s = Math.max(0, Math.floor(ms / 1000));
  const p = (n: number) => String(n).padStart(2, "0");
  const h = Math.floor(s / 3600);
  return h ? `${h}:${p(Math.floor(s / 60) % 60)}:${p(s % 60)}` : `${Math.floor(s / 60)}:${p(s % 60)}`;
}

/** A difference of times, signed: `+1:02`, `-0:30`. */
const delta = (ms: number) => `${ms < 0 ? "-" : "+"}${duration(Math.abs(ms))}`;

/** A day and time, `2026-12-03 21:00`, in this computer's time zone. */
function when(ms: number): string {
  const d = new Date(ms);
  const p = (n: number) => String(n).padStart(2, "0");
  return `${d.getFullYear()}-${p(d.getMonth() + 1)}-${p(d.getDate())} ${p(d.getHours())}:${p(d.getMinutes())}`;
}

/** An act's name: "Act 3", Path of Exile 2's interludes "Interlude 1". */
const actName = (act: string) => (act.startsWith("I") ? t("leveling.interlude", { n: act.slice(1) }) : t("leveling.act", { act }));

const gameName = (game: "poe1" | "poe2") => (game === "poe2" ? "POE2" : "POE1");
const folderName = (path: string) => path.replace(/[\\/]+$/, "").split(/[\\/]/).pop() ?? path;
/** A log's tab: its game and realm (`POE1 · 腾讯服`), its folder's name beside them when another has the same. */
function tabLabel(w: Watched, all: Watched[]): string {
  const name = (x: Watched) => `${x.game ? gameName(x.game) : folderName(x.root)} · ${x.tencent ? t("patch.tencent") : t("patch.official")}`;
  const own = name(w);
  return all.filter((x) => name(x) === own).length > 1 ? `${own} (${folderName(w.root)})` : own;
}

const RATING_TONE: Record<string, BadgeTone> = { best: "primary", fine: "neutral", low: "warning", high: "warning" };

/** A line of a panel: its name, and what it is. */
function Line(props: { label: string; children: JSX.Element }) {
  return (
    <View class="flex-row items-center gap-3">
      <Text class="w-20 text-sm text-muted-foreground">{props.label}</Text>
      <View class="flex-1">{props.children}</View>
    </View>
  );
}

/** Where the player is and how the run goes, in one bar: the area (its act, level, visit, town or waypoint), the
 * character and the experience the area gives it, the run's time, state and deaths. */
function NowBar(props: { w: Watched; campaign: Campaign; run: Run | undefined }) {
  const area = () => props.w.progress.area;
  const known = () => {
    const a = area();
    return a ? props.campaign.areas[a.id] : undefined;
  };
  const level = () => props.w.progress.level;
  const rating = () => {
    const a = area();
    const l = level();
    return a && l && a.level > 0 && !known()?.town ? xpRating(l, a.level) : null;
  };
  const visit = () => {
    const a = area();
    return a ? (props.run?.visits[a.id] ?? 0) : 0;
  };
  const state = () => (props.run ? runState(props.run, props.w.progress.runs.at(-1) === props.run, now()) : null);
  return (
    <Card bodyClass="flex-row flex-wrap items-center gap-x-8 gap-y-3 px-5 py-4" testID="leveling-now">
      <View class="min-w-64 flex-1 gap-1.5">
        <View class="flex-row items-center gap-2">
          <Icon name="map-pin" tone="primary" />
          <Text class="shrink truncate font-display text-2xl text-foreground" testID="leveling-area">
            {known() ? nameIn(known()!.name, lang()) : area() ? t("leveling.unknownArea") : t("leveling.noArea")}
          </Text>
        </View>
        <View class="flex-row flex-wrap items-center gap-1.5">
          <If when={known()}>{(a) => <Badge label={actName(a().act)} tone="primary" />}</If>
          <If when={area()}>{(a) => <Badge label={t("leveling.areaLevel", { level: a().level })} />}</If>
          <If when={visit() > 1}>
            <Badge label={t("leveling.visitN", { n: visit() })} tone="warning" />
          </If>
          <If when={known()?.town}>
            <Badge label={t("leveling.town")} icon="flag" />
          </If>
          <If when={known()?.wp}>
            <Badge label={t("leveling.waypoint")} icon="route" />
          </If>
        </View>
      </View>
      <View class="min-w-56 gap-1.5">
        <Text class="text-sm text-foreground">
          {props.w.progress.character ? `${props.w.progress.character} · ${props.w.progress.className ?? ""} · ${t("leveling.level", { level: level() ?? "?" })}` : t("leveling.character")}
        </Text>
        <If when={rating()} else={<Text class="text-xs text-muted-foreground">{t("leveling.xp")} —</Text>}>
          {(r) => (
            <View class="flex-row items-center gap-2">
              <Badge label={tx(`leveling.xpRating.${r()}`)} tone={RATING_TONE[r()]} />
              <Text class="text-xs tabular-nums text-muted-foreground">
                {t("leveling.xpShare", { share: `${Math.round(xpMultiplier(level()!, area()!.level) * 100)}%` })}
              </Text>
            </View>
          )}
        </If>
      </View>
      <If when={props.run} else={<Text class="text-sm text-muted-foreground">{t("leveling.noRunHint")}</Text>}>
        {(run) => (
          <View class="items-end gap-1" testID="leveling-run">
            <View class="flex-row items-center gap-2">
              <Icon name="timer" tone="primary" />
              <Text class="font-mono text-3xl tabular-nums text-foreground" testID="leveling-time">
                {duration(played(run(), now()))}
              </Text>
            </View>
            <View class="flex-row items-center gap-2">
              <If when={state()}>{(s) => <Badge label={s().label} tone={s().tone} />}</If>
              <Icon name="skull" tone="muted" size="xs" />
              <Text class="text-xs tabular-nums text-muted-foreground">{`${t("leveling.deaths")} ${run().deaths}`}</Text>
            </View>
          </View>
        )}
      </If>
    </Card>
  );
}

/** A run's state: running (or paused, nothing for a while), done, or left for another character. */
function runState(run: Run, latest: boolean, at: number): { label: string; tone: BadgeTone } {
  if (run.endedAt !== null) return { label: t("leveling.finished"), tone: "primary" };
  if (!latest) return { label: t("leveling.abandoned"), tone: "neutral" };
  return at - run.lastAt > IDLE ? { label: t("leveling.paused"), tone: "neutral" } : { label: t("leveling.running"), tone: "up" };
}

/** The run's acts: when it reached each and how long it spent in it, against the best run. */
function ActsTable(props: { w: Watched; run: Run | undefined }) {
  const best = () => (props.run ? bestRun(props.w.progress.runs, props.run) : undefined);
  const acts = () => (props.run ? actTimes(props.run, now()) : []);
  const bestReached = (act: string) => {
    const b = best();
    return b ? actTimes(b, now()).find((a) => a.act === act)?.reached : undefined;
  };
  return (
    <If when={acts().length} else={<Text class="text-sm text-muted-foreground">{t("leveling.noRunHint")}</Text>}>
      <View class="gap-1">
        <Text class="pb-1 text-xs text-muted-foreground">
          {props.run ? `${props.run.character ?? "—"} · ${t("leveling.level", { level: props.run.level })} · ${t("leveling.started", { when: when(props.run.startedAt) })}` : ""}
        </Text>
        <View class="flex-row gap-2 border-b border-border pb-1">
          <Text class="flex-1 text-xs text-muted-foreground">{t("leveling.acts")}</Text>
          <Text class="w-24 text-right text-xs text-muted-foreground">{t("leveling.reached")}</Text>
          <Text class="w-24 text-right text-xs text-muted-foreground">{t("leveling.spent")}</Text>
          <If when={best()}>
            <Text class="w-24 text-right text-xs text-muted-foreground">{t("leveling.vsBest")}</Text>
          </If>
        </View>
        <Each of={acts()} key={(a) => a.act}>
          {(a) => (
            <View class="min-h-7 flex-row items-center gap-2">
              <Text class="flex-1 text-sm text-foreground">{actName(a().act)}</Text>
              <Text class="w-24 text-right font-mono text-sm tabular-nums text-muted-foreground">{duration(a().reached)}</Text>
              <Text class="w-24 text-right font-mono text-sm tabular-nums text-foreground">{duration(a().spent)}</Text>
              <If when={best()}>
                <Text
                  class={`w-24 text-right font-mono text-sm tabular-nums ${
                    bestReached(a().act) === undefined ? "text-muted-foreground" : a().reached <= bestReached(a().act)! ? "text-positive" : "text-negative"
                  }`}
                >
                  {bestReached(a().act) === undefined ? "—" : delta(a().reached - bestReached(a().act)!)}
                </Text>
              </If>
            </View>
          )}
        </Each>
      </View>
    </If>
  );
}

/** An act's areas in the order the player meets them: where they are, where they went, what each is worth now. */
function RouteCard(props: { w: Watched; campaign: Campaign; run: Run | undefined }) {
  const here = () => props.w.progress.area?.id;
  const currentAct = () => {
    const id = here();
    return (id && props.campaign.areas[id]?.act) || props.run?.splits.at(-1)?.act || props.campaign.acts[0].act;
  };
  const picked = signal<string | null>(null);
  const act = () => picked() ?? currentAct();
  const areas = () => props.campaign.acts.find((a) => a.act === act())?.areas ?? [];
  const level = () => props.w.progress.level;
  return (
    <Card title={t("leveling.route")} bodyClass="p-4 gap-3" testID="leveling-route">
      <Segmented
        label={t("leveling.acts")}
        items={props.campaign.acts.map((a) => ({ value: a.act, label: a.act.startsWith("I") ? `${t("leveling.interlude", { n: a.act.slice(1) })}` : a.act }))}
        value={act()}
        onChange={(v) => picked.set(v === currentAct() ? null : v)}
        class="self-start"
      />
      <Text class="text-xs text-muted-foreground">{t("leveling.routeHint")}</Text>
      <View class="gap-0.5">
        <Each of={areas()} key={(id) => id}>
          {(id) => {
            const area = () => props.campaign.areas[id()];
            const isHere = () => here() === id();
            const visited = () => props.run?.visited.includes(id()) ?? false;
            const rating = () => (level() && !area().town ? xpRating(level()!, area().level) : null);
            return (
              <View class={`min-h-8 flex-row items-center gap-3 rounded-sm px-2 ${isHere() ? "bg-accent" : ""}`}>
                <View class="w-4 items-center">
                  <If when={isHere()} else={<If when={visited()}>{<Icon name="check" size="xs" tone="muted" label={t("leveling.visited")} />}</If>}>
                    <Icon name="map-pin" size="xs" tone="primary" label={t("leveling.here")} />
                  </If>
                </View>
                <Text class={`flex-1 text-sm ${isHere() ? "font-semibold text-primary" : visited() ? "text-muted-foreground" : "text-foreground"}`}>{nameIn(area().name, lang())}</Text>
                <If when={area().town}>
                  <Icon name="flag" size="xs" tone="muted" label={t("leveling.town")} />
                </If>
                <If when={area().wp}>
                  <Icon name="route" size="xs" tone="muted" label={t("leveling.waypoint")} />
                </If>
                <Text class="w-10 text-right font-mono text-sm tabular-nums text-muted-foreground">{area().town ? "" : String(area().level)}</Text>
                <View class="w-24 items-end">
                  <If when={rating()}>{(r) => <Badge label={`${Math.round(xpMultiplier(level()!, area().level) * 100)}%`} tone={RATING_TONE[r()]} />}</If>
                </View>
              </View>
            );
          }}
        </Each>
      </View>
    </Card>
  );
}

/** What a build's gem row says of where it is got. */
function sourceText(source: GemSource, campaign: Campaign): string[] {
  const quest = (id: string) => nameIn(campaign.quests?.[id]?.name, lang());
  const npc = (id?: string) => (id ? nameIn(campaign.npcs?.[id], lang()) : "");
  const actOf = (id: string) => actName(campaign.quests?.[id]?.act ?? "?");
  const out: string[] = [];
  if (source.reward) {
    const r = source.reward;
    out.push(`${actOf(r.quest)} · ${r.npc ? t("leveling.rewardFrom", { quest: quest(r.quest), npc: npc(r.npc) }) : t("leveling.reward", { quest: quest(r.quest) })}`);
  }
  if (source.vendor) out.push(`${actOf(source.vendor.quest)} · ${t("leveling.sold", { npc: npc(source.vendor.npc), quest: quest(source.vendor.quest) })}`);
  return out.length ? out : [t("leveling.notInCampaign")];
}

/** The build open in POB: its class and gems (each support or not), read again as it changes. */
const openBuild = resource(
  () => (service.game() === "poe1" && build.open() ? build.revision() + 1 : false),
  async () => {
    type Gem = { id?: string; gameId?: string; name: string; support: boolean };
    const [summary, skills] = await Promise.all([pob<Summary>("summary"), pob<{ groups: { gems: Gem[] }[] }>("mcp.skills")]);
    const gems: BuildGem[] = skills.groups.flatMap((g) => g.gems.filter((x) => x.id).map((x) => ({ id: gameIdOf(x.id!, x.gameId), name: x.name, support: x.support })));
    return { name: summary.name, className: summary.className, gems };
  },
);

/** The build's gems and where the campaign gives them, for its class (Path of Exile 1). */
function GemsCard(props: { w: Watched; campaign: Campaign; run: Run | undefined }) {
  const sources = computed(() => {
    const b = openBuild();
    return b ? gemSources(props.campaign, b.gems, b.className, props.w.tencent) : [];
  });
  // the gems' names as the realm's game names them (Tencent's in Simplified Chinese)
  const names = computed(() => {
    const list = sources();
    if (!list.length) return [] as string[];
    const code = language() ?? "";
    return JSON.parse(Pob.gameNames("poe1", code, JSON.stringify(list.map((s) => ({ name: s.gem.name, kind: "gem" }))))) as string[];
  });
  const reached = () => Math.max(0, ...(props.run?.splits.map((s) => Number(s.act)) ?? [0]));
  return (
    <View class="gap-3" testID="leveling-gems">
      <If when={openBuild()}>{(b) => <Text class="text-xs text-muted-foreground">{`${b().name} · ${b().className}`}</Text>}</If>
      <If when={props.campaign.game === "poe1"} else={<Text class="text-sm text-muted-foreground">{t("leveling.gemsPoe2")}</Text>}>
        <If
          when={openBuild()}
          else={
            <View class="flex-row items-center gap-3">
              <Text class="flex-1 text-sm text-muted-foreground">{openBuild.loading() ? t("leveling.reading") : t("leveling.gemsOpen")}</Text>
              <Button label={t("leveling.gemsOpenButton")} icon="arrow-right" size="sm" onPress={() => openTab("pob")} />
            </View>
          }
        >
          <Text class="text-xs text-muted-foreground">{`${t("leveling.gemsHint")}${props.w.tencent ? ` ${t("leveling.gemsTencent")}` : ""}`}</Text>
          <View class="gap-0.5">
            <Each of={sources()} key={(s) => s.gem.id}>
              {(s) => {
                const i = () => sources().indexOf(s());
                const now = () => Number.isFinite(s().act) && s().act <= reached();
                return (
                  <View class={`min-h-8 flex-row items-center gap-3 rounded-sm px-2 ${now() ? "bg-accent/50" : ""}`}>
                    <Icon name="gem" size="xs" tone={s().gem.support ? "muted" : "primary"} />
                    <View class="flex-1 gap-0.5 py-1">
                      <Text class="text-sm text-foreground">{names()[i()] ?? s().gem.name}</Text>
                      <Each of={sourceText(s(), props.campaign)}>{(line) => <Text class="text-xs text-muted-foreground">{line()}</Text>}</Each>
                    </View>
                    <If when={now()}>
                      <Badge label={t("leveling.available")} tone="primary" />
                    </If>
                    <CopyName english={s().gem.name} kind="gem" />
                  </View>
                );
              }}
            </Each>
          </View>
        </If>
      </If>
    </View>
  );
}

/** The runs of the log, newest first, the best marked. */
function HistoryCard(props: { w: Watched }) {
  const runs = () => [...props.w.progress.runs].reverse().filter((r) => r.character);
  const best = () => bestRun(props.w.progress.runs);
  return (
    <View class="gap-1" testID="leveling-history">
      <If when={runs().length} else={<Text class="text-sm text-muted-foreground">{t("leveling.noHistory")}</Text>}>
        <Each of={runs()} key={(r) => r.startedAt}>
          {(r) => {
            const state = () => runState(r(), props.w.progress.runs.at(-1) === r(), now());
            return (
              <Row class="px-2">
                <View class="flex-row items-center gap-3">
                  <Text class="w-36 font-mono text-xs tabular-nums text-muted-foreground">{when(r().startedAt)}</Text>
                  <Text class="flex-1 truncate text-sm text-foreground">{`${r().character} · ${t("leveling.level", { level: r().level })}`}</Text>
                  <If when={best() === r()}>
                    <Badge label={t("leveling.best")} tone="primary" icon="crown" />
                  </If>
                  <Badge label={state().label} tone={state().tone} />
                  <View class="w-16 flex-row items-center justify-end gap-1">
                    <Icon name="skull" size="xs" tone="muted" />
                    <Text class="text-xs tabular-nums text-muted-foreground">{String(r().deaths)}</Text>
                  </View>
                  <Text class="w-20 text-right font-mono text-sm tabular-nums text-foreground">{duration(played(r(), now()))}</Text>
                </View>
              </Row>
            );
          }}
        </Each>
      </If>
    </View>
  );
}

/** What the panel under the guide shows: the run's acts, the build's gems, the runs before. */
type More = "acts" | "gems" | "runs";
const MORE: More[] = ["acts", "gems", "runs"];

/** One log's tab. */
function LogPanel(props: { w: Watched; campaign: Campaign }) {
  const added = resource(
    () => props.w.log,
    (log) => isAdded(log),
  );
  const run = () => props.w.progress.runs.at(-1);
  const more = signal<More>("acts");
  return (
    <View class="gap-4" testID="leveling-log">
      <View class="flex-row items-center gap-2">
        <Icon name="file-text" tone="muted" size="sm" />
        <Text class="flex-1 truncate text-xs text-muted-foreground">{props.w.log}</Text>
        <IconButton icon="folder-open" size="sm" label={t("leveling.openFolder")} onPress={() => Pob.openDir(props.w.root)} />
        <If when={added()}>
          <IconButton icon="trash" size="sm" label={t("leveling.remove")} onPress={() => void removeLog(props.w.log)} />
        </If>
      </View>
      <If when={props.w.error}>{(e) => <Text class="text-sm text-destructive">{e()}</Text>}</If>
      <If when={props.w.ready} else={<View class="flex-row items-center gap-2"><Spinner size="sm" /><Text class="text-sm text-muted-foreground">{t("leveling.reading")}</Text></View>}>
        <NowBar w={props.w} campaign={props.campaign} run={run()} />
        <View class="flex-row flex-wrap items-start gap-4">
          <View class="min-w-[440px] flex-[3] gap-4">
            <GuideCard w={props.w} campaign={props.campaign} file={guides()?.[props.campaign.game]} />
            <MapCard w={props.w} campaign={props.campaign} />
          </View>
          <View class="min-w-80 flex-[2] gap-4">
            <RouteCard w={props.w} campaign={props.campaign} run={run()} />
            <NoteCard w={props.w} campaign={props.campaign} />
          </View>
        </View>
        <Card bodyClass="gap-3 px-4 pb-4">
          <Tabs label={t("leveling.more")} items={MORE.map((m) => ({ value: m, label: tx(`leveling.moreTabs.${m}`) }))} value={more()} onChange={(v: More) => more.set(v)} class="h-9 border-b border-border" />
          <If when={more() === "acts"}>
            <ActsTable w={props.w} run={run()} />
          </If>
          <If when={more() === "gems"}>
            <GemsCard w={props.w} campaign={props.campaign} run={run()} />
          </If>
          <If when={more() === "runs"}>
            <HistoryCard w={props.w} />
          </If>
        </Card>
      </If>
    </View>
  );
}

const stack = createNavStack<{ page: "leveling" }>([{ page: "leveling" }]);

/** The tab: its page in a stack of its own, as the price patch's. */
export function LevelingView() {
  return (
    <NavStack state={stack} class="flex-1">
      {() => <LevelingPage />}
    </NavStack>
  );
}

function LevelingPage() {
  void startLeveling();
  void loadLevelingSettings();
  const chosen = signal<string | null>(null);
  // the logs of the game chosen in the title bar (and those whose game no area has said yet), the latest played first
  const list = computed(() =>
    watched()
      .filter((w) => w.game === appGame() || (w.game === null && w.ready))
      .sort((a, b) => b.lastAt - a.lastAt),
  );
  const shown = () => list().find((w) => w.log === chosen()) ?? list()[0];
  // where the player is in the log shown, for the overlay and the voice
  const campaignShown = () => {
    const w = shown();
    const all = campaigns();
    return w && all ? all[w.game ?? appGame()] : undefined;
  };
  const here = computed(() => {
    const w = shown();
    const c = campaignShown();
    return w && c ? hereOf(w, c, guides()?.[c.game]) : null;
  });
  followVoice(here);
  const add = async () => {
    try {
      const log = await addLog();
      if (log) chosen.set(log);
    } catch (e) {
      toast(e instanceof Error ? e.message : String(e), "error");
    }
  };
  return (
    <Page
      title={t("leveling.title")}
      subtitle={t("leveling.subtitle")}
      testID="page-leveling"
      actions={
        <>
          <LevelingSwitches />
          <Popover trigger={<IconButton icon="info" size="sm" label={t("leveling.title")} testID="leveling-about" />} align="end" class="w-96 gap-3 p-4">
            <Text class="text-sm text-popover-foreground">{t("leveling.intro")}</Text>
          </Popover>
          <Button label={t("leveling.add")} icon="file-plus" size="sm" onPress={add} testID="leveling-add" />
        </>
      }
    >
      <Overlay here={() => here()} w={shown} campaign={campaignShown} />
      <If when={list().length}>
        <Tabs label={t("leveling.title")} items={list().map((w) => ({ value: w.log, label: tabLabel(w, list()) }))} value={shown()?.log ?? ""} onChange={(log: string) => chosen.set(log)} class="h-9 border-b border-border" />
      </If>
      <If when={searched() ? campaigns() : null} else={<Spinner />}>
        {(all) => (
          <If
            when={shown()}
            else={
              watched().length ? (
                <Empty icon="file-text" title={t("leveling.noLogs")} description={t("leveling.otherGame", { game: gameName(appGame()) })} action={<Button label={t("leveling.add")} icon="file-plus" onPress={add} />} />
              ) : (
                <Empty icon="file-text" title={t("leveling.noLogs")} description={t("leveling.noLogsHint")} action={<Button label={t("leveling.add")} icon="file-plus" onPress={add} />} />
              )
            }
          >
            {(w) => (
              <Each of={[w().log]} key={(x) => x}>
                {() => <LogPanel w={shown()!} campaign={all()[shown()!.game ?? appGame()]} />}
              </Each>
            )}
          </If>
        )}
      </If>
      <Text class="text-xs text-muted-foreground">{t("leveling.notes")}</Text>
    </Page>
  );
}
