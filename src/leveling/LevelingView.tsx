// The Leveling tab (a main tab): the player's way through the campaign, the area they are in as the game's log tells
// it, as poenavi (buri34/poenavi) follows it: the guide to the area, its map, and the act's route. Every name is the
// language's, Tencent's in Simplified Chinese.
import { computed, signal, Text, View } from "nsh";
import { createNavStack, NavStack } from "nsh/base";
import { t } from "nsh/i18n";
import { Badge, Button, Card, Empty, Icon, IconButton, Popover, Segmented, Spinner, toast } from "../ui";
import { isTencent, marketRealm } from "../editor/market-realm";
import { Page } from "../market/ui/Page";
import { appGame } from "../app-settings";
import { language } from "../editor/i18n";
import { type Campaign, type Lang, nameIn } from "./core/campaign";
import { type Run } from "./core/progress";
import { addLog, campaigns, guides, searched, startLeveling, type Watched, watched } from "./store";
import { followVoice, GuideCard, hereOf, LevelingSwitches, MapCard, Overlay } from "./Guide";
import { loadLevelingSettings } from "./settings";
import { inLab } from "./core/lab";
import { labAreaName } from "./compass";
import { LabCard } from "./Lab";

const lang = (): Lang => (language() ?? "en") as Lang;

/** An act's name: "Act 3", Path of Exile 2's interludes "Interlude 1". */
const actName = (act: string) => (act.startsWith("I") ? t("leveling.interlude", { n: act.slice(1) }) : t("leveling.act", { act }));

const gameName = (game: "poe1" | "poe2") => (game === "poe2" ? "POE2" : "POE1");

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
            {known() ? nameIn(known()!.name, lang()) : area() ? (labAreaName(area()!.id, lang()) ?? t("leveling.unknownArea")) : t("leveling.noArea")}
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
  // Path of Exile 2's 1.0 made Acts 5 and 6 of what were the interludes: Tencent's client, not on 1.0 yet, has the
  // interludes still and the others Acts 5 and 6 only. The act the player is in always shows.
  const acts = () =>
    props.campaign.acts.filter(
      (a) => props.campaign.game !== "poe2" || a.act === currentAct() || (props.w.tencent ? !["5", "6"].includes(a.act) : !a.act.startsWith("I")),
    );
  return (
    <Card title={t("leveling.route")} bodyClass="p-4 gap-3" testID="leveling-route">
      <Segmented
        label={t("leveling.acts")}
        items={acts().map((a) => ({ value: a.act, label: a.act.startsWith("I") ? `${t("leveling.interlude", { n: a.act.slice(1) })}` : a.act }))}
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
  // Path of Exile 1's Labyrinth: its card in place of the guide and the map while the player is in its rooms, above them
  // in its plaza, under the route elsewhere
  const lab = () => props.campaign.game === "poe1";
  const inside = () => lab() && inLab(props.w.progress.area?.id);
  return (
    <View class="gap-4" testID="leveling-log">
      <If when={props.w.error}>{(e) => <Text class="text-sm text-destructive">{e()}</Text>}</If>
      <If when={props.w.ready} else={<View class="flex-row items-center gap-2"><Spinner size="sm" /><Text class="text-sm text-muted-foreground">{t("leveling.reading")}</Text></View>}>
        <NowBar w={props.w} campaign={props.campaign} run={run()} />
        <View class="flex-row flex-wrap items-start gap-4">
          <View class="min-w-[440px] flex-[3] gap-4">
            <If when={inside()}>
              <LabCard w={props.w} />
            </If>
            {/* the plaza is an area of the campaign too (Act 3's), with its guide */}
            <If when={!inside() || props.campaign.areas[props.w.progress.area?.id ?? ""]}>
              <GuideCard w={props.w} campaign={props.campaign} file={guides()?.[props.campaign.game]} />
              <MapCard w={props.w} campaign={props.campaign} />
            </If>
          </View>
          <View class="min-w-80 flex-[2] gap-4">
            <RouteCard w={props.w} campaign={props.campaign} run={run()} />
            <If when={lab() && !inside()}>
              <LabCard w={props.w} />
            </If>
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
  // the logs of the game and realm chosen in the title bar (Tencent's client's, or the others'; those whose game no
  // area has said yet too), the latest played first
  const tencent = () => isTencent(marketRealm(appGame()));
  const list = computed(() =>
    watched()
      .filter((w) => (w.game === appGame() || (w.game === null && w.ready)) && w.tencent === tencent())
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
      <If when={searched() ? campaigns() : null} else={<Spinner />}>
        {(all) => (
          <If
            when={shown()}
            else={
              watched().length ? (
                <Empty icon="file-text" title={t("leveling.noLogs")} description={t("leveling.otherGame", { game: `${gameName(appGame())} · ${tencent() ? t("patch.tencent") : t("patch.official")}` })} action={<Button label={t("leveling.add")} icon="file-plus" onPress={add} />} />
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
