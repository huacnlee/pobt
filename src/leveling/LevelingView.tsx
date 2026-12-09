// The Leveling tab (a main tab): the player's way through the campaign, the area they are in as the game's log tells
// it, as poenavi (buri34/poenavi) follows it: the guide to the area, its map, and the act's route. Every name is the
// language's, Tencent's in Simplified Chinese.
import { computed, signal, Text, View } from "nsh";
import { createNavStack, NavStack } from "nsh/base";
import { t } from "nsh/i18n";
import { Badge, Button, Card, Empty, Icon, IconButton, Popover, Segmented, Spinner, Tabs, toast } from "../ui";
import { Page } from "../market/ui/Page";
import { appGame } from "../app-settings";
import { language } from "../editor/i18n";
import { type Campaign, type Lang, nameIn } from "./core/campaign";
import { type Run } from "./core/progress";
import { addLog, campaigns, guides, searched, startLeveling, type Watched, watched } from "./store";
import { followVoice, GuideCard, hereOf, LevelingSwitches, MapCard, Overlay } from "./Guide";
import { loadLevelingSettings } from "./settings";

const lang = (): Lang => (language() ?? "en") as Lang;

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

/** Where the player is: the area, its act and level, the visit it is, a town or a waypoint. */
function NowBar(props: { w: Watched; campaign: Campaign; run: Run | undefined }) {
  const area = () => props.w.progress.area;
  const known = () => {
    const a = area();
    return a ? props.campaign.areas[a.id] : undefined;
  };
  const visit = () => {
    const a = area();
    return a ? (props.run?.visits[a.id] ?? 0) : 0;
  };
  return (
    <Card bodyClass="gap-1.5 px-5 py-4" testID="leveling-now">
      <View class="gap-1.5">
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
    </Card>
  );
}

/** An act's areas in the order the player meets them: where they are, where they went, each one's level. */
function RouteCard(props: { w: Watched; campaign: Campaign; run: Run | undefined }) {
  const here = () => props.w.progress.area?.id;
  const currentAct = () => {
    const id = here();
    return (id && props.campaign.areas[id]?.act) || props.run?.splits.at(-1)?.act || props.campaign.acts[0].act;
  };
  const picked = signal<string | null>(null);
  const act = () => picked() ?? currentAct();
  const areas = () => props.campaign.acts.find((a) => a.act === act())?.areas ?? [];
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
              </View>
            );
          }}
        </Each>
      </View>
    </Card>
  );
}

/** One log's tab. */
function LogPanel(props: { w: Watched; campaign: Campaign }) {
  const run = () => props.w.progress.runs.at(-1);
  return (
    <View class="gap-4" testID="leveling-log">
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
          </View>
        </View>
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
        </>
      }
    >
      <Overlay here={() => here()} w={shown} campaign={campaignShown} />
      <If when={list().length > 1}>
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
