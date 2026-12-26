// The Leveling tab (a main tab): the player's way through the campaign, the area they are in as the game's log tells
// it, as poenavi (buri34/poenavi) follows it: the guide to the area, its map, and the act's route. Every name is the
// language's, Tencent's in Simplified Chinese.
import { computed, effect, signal, Text, untracked, View } from "nsh";
import { createNavStack, NavStack } from "nsh/base";
import { t } from "nsh/i18n";
import { Button, Empty, IconButton, Popover, Segmented, Spinner, toast } from "../ui";
import { isTencent, marketRealm } from "../editor/market-realm";
import { Page } from "../market/ui/Page";
import { appGame } from "../app-settings";
import { needArt } from "../editor/art";
import { planAct } from "./core/act-route";
import { type Campaign, placeOf, placesOf } from "./core/campaign";
import { runOf } from "./core/progress";
import { addLog, campaigns, facts, guides, searched, startLeveling, type Watched, watched } from "./store";
import { followVoice, GuideCard, hereOf, LevelingSwitches, MapCard, Overlay } from "./Guide";
import { ActCard } from "./ActMap";
import { NowBar } from "./Now";
import { RouteCard } from "./RouteCard";
import { RoutePresets } from "./RoutePresets";
import { loadPresets } from "./presets";
import { loadLevelingSettings } from "./settings";
import { inLab } from "./core/lab";
import { LabCard } from "./Lab";
import { followWatch } from "./watch";
import { WatchPanel } from "./CheckUp";
import { BuildGuide, BuildNow } from "./BuildGuide";
import { joinGuides } from "./guide-source";
import { keep, kept, loadBuilds, loadChosen } from "./build-choice";

const gameName = (game: "poe1" | "poe2") => (game === "poe2" ? "POE2" : "POE1");

/** The area whose page the build guide asked for: the campaign opens on it. */
const askedArea = signal<string | null>(null);

/** One log's tab. */
function LogPanel(props: { w: Watched; campaign: Campaign }) {
  const run = () => props.w.progress.runs.at(-1);
  // Path of Exile 1's Labyrinth: its card in place of the guide and the map while the player is in its rooms, above them
  // in its plaza, under the route elsewhere
  const lab = () => props.campaign.game === "poe1";
  const inside = () => lab() && inLab(props.w.progress.area?.id);
  // places: an area the story makes again under another id is the one the map has
  const here = () => {
    const id = props.w.progress.area?.id;
    return id && placeOf(props.campaign, id);
  };
  const visited = computed(() => placesOf(props.campaign, [...(runOf(props.w.progress)?.visited ?? []), ...(here() ? [here()!] : [])]));
  const currentAct = () => {
    const area = props.campaign.areas[here() ?? ""];
    return (area && !area.gone && area.act) || run()?.splits.at(-1)?.act || props.campaign.acts[0].act;
  };
  // the area whose page shows and the act whose map does, where the player is until they choose; going into another
  // area shows that one
  const chosen = signal<string | null>(null);
  const picked = signal<string | null>(null);
  const area = () => (chosen() === here() ? null : chosen());
  const act = () => picked() ?? (chosen() ? props.campaign.areas[chosen()!].act : currentAct());
  const go = (id: string | null) => {
    chosen.set(id);
    picked.set(null);
  };
  const entered = computed(() => `${here()}:${props.w.progress.area?.seed}`);
  effect(() => {
    entered();
    untracked(() => {
      go(askedArea());
      askedArea.set(null);
    });
  });
  const acts = () => props.campaign.acts.map((a) => a.act);
  const known = () => facts()?.[props.campaign.game];
  const shown = () => area() ?? here();
  // the act chosen, and the one they are in, as they stand for this player
  const planOf = (a: string) => (known() ? planAct(props.campaign, known()!, a, here(), visited(), !!runOf(props.w.progress)) : undefined);
  const plan = computed(() => planOf(act()));
  const nowPlan = computed(() => (act() === currentAct() ? plan() : planOf(currentAct())));
  needArt(props.campaign.game);
  return (
    <View class="gap-4" testID="leveling-log">
      <If when={props.w.error}>{(e) => <Text class="text-sm text-destructive">{e()}</Text>}</If>
      <If when={props.w.ready} else={<View class="flex-row items-center gap-2"><Spinner size="sm" /><Text class="text-sm text-muted-foreground">{t("leveling.reading")}</Text></View>}>
        <NowBar w={props.w} campaign={props.campaign} run={run()} facts={known()} file={guides()?.[props.campaign.game]} plan={nowPlan()} onArea={go} />
        <WatchPanel w={props.w} campaign={props.campaign} onArea={go} />
        <ActCard campaign={props.campaign} facts={known()} plan={plan()} act={act()} acts={acts()} level={props.w.progress.level} here={here()} shown={shown()} visited={visited()} onAct={(a) => picked.set(a)} onArea={go} />
        {/* the build of the guide chosen, for this act */}
        <BuildNow w={props.w} campaign={props.campaign} area={shown()} onArea={go} />
        <If when={inside()}>
          <LabCard w={props.w} />
        </If>
        {/* the plaza is an area of the campaign too (Act 3's), with its guide */}
        <If when={!inside() || area() || props.campaign.areas[here() ?? ""]}>
          <View class="flex-row flex-wrap items-start gap-4">
            <View class="min-w-[400px] flex-1">
              <GuideCard w={props.w} campaign={props.campaign} file={guides()?.[props.campaign.game]} facts={known()} area={area()} onArea={go} />
            </View>
            <MapCard w={props.w} campaign={props.campaign} area={area()} />
          </View>
        </If>
        <If when={lab() && !inside()}>
          <LabCard w={props.w} />
        </If>
        <RouteCard campaign={props.campaign} facts={known()} plan={plan()} visited={visited()} act={act()} here={here()} shown={shown()} onArea={go} />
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
  void loadPresets();
  void loadBuilds();
  void loadChosen();
  joinGuides();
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
  followWatch(shown, campaignShown);
  const openArea = (id: string) => {
    askedArea.set(id);
    keep({ view: "campaign" });
  };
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
      testID="page-leveling"
      actions={
        <>
          <LevelingSwitches />
          <If when={campaigns()}>{(all) => <RoutePresets campaign={all()[appGame()]} />}</If>
          <Popover trigger={<IconButton icon="info" size="sm" label={t("leveling.title")} testID="leveling-about" />} align="end" class="w-96 gap-3 p-4">
            <Text class="text-sm text-popover-foreground">{t("leveling.intro")}</Text>
            <Text class="text-xs text-muted-foreground">{t("leveling.guideCredit")}</Text>
            <Text class="text-xs text-muted-foreground">{t("leveling.mapCredit")}</Text>
            <Text class="text-xs text-muted-foreground">{t("leveling.factsCredit", { site: appGame() === "poe2" ? "poe2db" : "poedb" })}</Text>
            <Text class="text-xs text-muted-foreground">{t("leveling.notes")}</Text>
          </Popover>
        </>
      }
    >
      <Overlay here={() => here()} w={shown} campaign={campaignShown} />
      <Segmented
        label={t("leveling.title")}
        items={[
          { value: "campaign", label: t("leveling.build.campaign"), testID: "view-campaign" },
          { value: "guide", label: t("leveling.build.title"), testID: "view-guide" },
        ]}
        value={kept().view}
        onChange={(view) => keep({ view })}
      />
      <If when={searched() ? campaigns() : null} else={<Spinner />}>
        {(all) => (
          <If when={kept().view === "campaign"} else={<BuildGuide w={shown()} campaign={all()[appGame()]} onArea={shown() ? openArea : undefined} />}>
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
          </If>
        )}
      </If>
    </Page>
  );
}
