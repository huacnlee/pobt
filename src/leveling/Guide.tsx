// The guide to the area the player is in or chose (poenavi's, translated), what is there (Areas.tsx), and the overlay: a small
// window over the game with the area, the experience, the run's time and the guide's short form (poenavi's みになび).
import { runOf } from "./core/progress";
import { computed, effect, Image, type JSX, cleanup, platform, resource, signal, Text, untracked, View } from "nsh";
import { later } from "../ui/later";
import { GlobalShortcut, Window, type WindowRef } from "nsh/desktop";
import { Pob } from "pobt/native";
import { t } from "nsh/i18n";
import { Button, Card, DragsWindow, FieldRow, IconButton, Modal, Popover, Segmented, Slider, Spinner, Switch as Toggle, windowDrag } from "../ui";
import { tx } from "../market/data/i18n";
import { language } from "../editor/i18n";
import { type Campaign, type Lang, nameIn, placeOf, placesOf } from "./core/campaign";
import { planAct } from "./core/act-route";
import { areaLinks, type Facts } from "./core/facts";
import { ARROWS, type Guide, type GuideFile, guideFor, plainText, ROUTES, textIn, withoutFights } from "./core/guide";
import { AreaFactsList, AreaNote, Heading, LaterSteps, NotBeen, rewardKinds } from "./Areas";
import { Fold } from "./Fold";
import { GuideText } from "./GuideText";
import { RewardLine } from "./pictures";
import { wayTo } from "./Now";
import { changePreset, noteOn, presetUsed } from "./presets";
import { changeLevelingSettings, levelingSettings, type MapTurn } from "./settings";
import { facts, type Watched } from "./store";
import { backOf, type LayoutGame, type LayoutStep, pickOf, stepOf } from "./core/layouts";
import { areaLayouts, clearLayoutPicture, dropLayoutPicture, type FitPicture, fitLayoutPicture, layoutPicture, layoutsFailure, layoutsLoading, loadLayouts, prefetchArea, retryLayouts } from "./layouts";
import { labAreaName } from "./compass";
import { LabOverlay, labOf, LabWhere } from "./Lab";
import { WatchLine } from "./CheckUp";

const lang = (): Lang => (language() ?? "en") as Lang;

/** Where the player is in a log, and the guide to it. */
export interface Here {
  id: string;
  level: number;
  /** The instance of the area (the log's seed). */
  seed: number;
  act?: string;
  visit: number;
  guide: Guide | null;
}

/** The area the player is in and its guide, of `w`'s latest run: by the visit, the run's flags, its act and the route
 * chosen of that act. */
export function hereOf(w: Watched, campaign: Campaign, file: GuideFile | undefined): Here | null {
  const area = w.progress.area;
  if (!area) return null;
  const run = w.progress.runs.at(-1);
  const act = run?.splits.at(-1)?.act ?? campaign.areas[area.id]?.act;
  const visit = run?.visits[area.id] ?? 1;
  const ownAct = campaign.areas[area.id]?.act;
  const route = ownAct ? presetUsed(campaign.game).routes[ownAct] : undefined;
  const guide = file ? guideFor(file, area.id, act, visit, new Set(run?.flags ?? []), route) : null;
  return { id: area.id, level: area.level, seed: area.seed, act, visit, guide };
}

/** Area `id` as `hereOf` gives the one the player is in: its guide as it would be there now. */
export function thereOf(w: Watched, campaign: Campaign, file: GuideFile | undefined, id: string): Here {
  const { act, level } = campaign.areas[id];
  const run = w.progress.runs.at(-1);
  const visit = Math.max(1, run?.visits[id] ?? 1);
  return { id, level, seed: 0, act, visit, guide: file ? guideFor(file, id, act, visit, new Set(run?.flags ?? []), presetUsed(campaign.game).routes[act]) : null };
}

/** An area's page, the one the player is in or the one chosen (`area`): what to do, which way, the layout, tips, what to
 * do there later, what is there; the route of an act with two. */
export function GuideCard(props: { w: Watched; campaign: Campaign; file: GuideFile | undefined; facts: Facts | undefined; area: string | null; onArea: (id: string | null) => void }) {
  const here = computed(() => (props.area ? thereOf(props.w, props.campaign, props.file, props.area) : hereOf(props.w, props.campaign, props.file)));
  const known = () => {
    const h = here();
    return h && props.campaign.areas[h.id];
  };
  const visited = computed(() => placesOf(props.campaign, runOf(props.w.progress)?.visited ?? []));
  // what is there is known of the place, by whichever id the story has it now
  const place = () => placeOf(props.campaign, here()?.id ?? "");
  const links = computed(() => areaLinks(props.campaign, here()?.act));
  const objective = () => {
    const g = here()?.guide;
    return textIn(g?.objective ?? g?.summary, lang());
  };
  const ownAct = () => {
    const h = here();
    return h ? props.campaign.areas[h.id]?.act : undefined;
  };
  const routes = () => (props.campaign.game === "poe1" && ownAct() ? ROUTES[ownAct()!] : undefined);
  const section = (title: string, text: () => string) => (
    <If when={text()}>
      {(s) => (
        <View class="gap-1">
          <Heading text={title} />
          <GuideText text={s()} link={links()} onArea={props.onArea} campaign={props.campaign} facts={props.facts} />
        </View>
      )}
    </If>
  );
  // the head says what to do where the player is
  const said = () => !props.area && !!known();
  const note = () => noteOn(props.campaign.game, here()?.id ?? "");
  const arrow = () => {
    const d = here()?.guide?.direction;
    return d && d !== "none" ? ARROWS[d] : undefined;
  };
  const layout = () => textIn(here()?.guide?.layout, lang());
  return (
    <Card
      title={known() ? `${t("leveling.guide")} · ${nameIn(known()!.name, lang())}` : t("leveling.guide")}
      bodyClass="p-4 gap-3"
      testID="leveling-guide"
      actions={
        <If when={props.area}>
          <Button label={t("leveling.backHere")} icon="map-pin" size="sm" onPress={() => props.onArea(null)} />
        </If>
      }
    >
      <If when={routes()}>
        {(list) => (
          <View class="flex-row items-center gap-2">
            <Text class="text-sm text-muted-foreground">{t("leveling.routeChoice")}</Text>
            <Segmented
              label={t("leveling.routeChoice")}
              items={list().map((r) => ({ value: r, label: tx(`leveling.routes.${r}`) }))}
              value={presetUsed(props.campaign.game).routes[ownAct()!] ?? "standard"}
              onChange={(v) => changePreset(props.campaign.game, { routes: { ...presetUsed(props.campaign.game).routes, [ownAct()!]: v } })}
            />
          </View>
        )}
      </If>
      <If when={note()}>{(n) => <Text class="text-sm text-foreground">{n()}</Text>}</If>
      <If when={here()?.guide} else={<Text class="text-sm text-muted-foreground">{here() ? t("leveling.noGuide") : t("leveling.noArea")}</Text>}>
        {(g) => (
          <View class="gap-3">
            {section(t("leveling.objective"), () => (said() ? "" : objective()))}
            <If when={arrow() || layout()}>
              <View class="gap-1">
                <View class="flex-row items-center gap-2">
                  <Heading text={t("leveling.layout")} />
                  <If when={arrow()}>{(a) => <Text class="text-2xl leading-none text-foreground">{a()}</Text>}</If>
                </View>
                <If when={layout()}>{(text) => <GuideText text={text()} link={links()} onArea={props.onArea} campaign={props.campaign} facts={props.facts} />}</If>
              </View>
            </If>
            {section(t("leveling.tips"), () => withoutFights(textIn(g().tips, lang())))}
          </View>
        )}
      </If>
      <If when={known()}>
        {/* an area asked for shows all of itself */}
        <Fold title={t("leveling.more")} open={!!props.area} of={props.area ?? ""} testID="guide-more">
          <If when={props.file}>{(file) => <LaterSteps campaign={props.campaign} facts={props.facts} file={file()} id={here()!.id} now={objective()} onArea={props.onArea} />}</If>
          <If when={props.facts}>
            {(f) => (
              <>
                <If when={runOf(props.w.progress)}>
                  <NotBeen campaign={props.campaign} facts={f()} id={place()} visited={visited()} onArea={props.onArea} />
                </If>
                <AreaFactsList campaign={props.campaign} facts={f()} id={place()} met={said()} onArea={props.onArea} />
              </>
            )}
          </If>
          <AreaNote campaign={props.campaign} id={here()!.id} />
        </Fold>
      </If>
    </Card>
  );
}

const SPEECH: Record<string, string> = { en: "en", "zh-rCN": "zh-CN", "zh-rTW": "zh-TW", "ko-KR": "ko" };

/** Speaks the short guide of each area as the player goes in, while the voice is on. */
export function followVoice(here: () => Here | null) {
  let said = "";
  effect(() => {
    const h = here();
    const on = levelingSettings().voice;
    const l = lang();
    if (!on || !h) return;
    const g = h.guide;
    const text = plainText(textIn(g?.mini?.voice ?? g?.mini?.text ?? g?.objective, l));
    const key = `${h.id}:${h.visit}:${text}`;
    if (!text || key === said) return;
    said = key;
    untracked(() => Pob.levelingSpeak(text, SPEECH[l] ?? "en"));
  });
}

/** The overlay's content: the area, its short guide, its map. */
function OverlayContent(props: {
  here: () => Here | null;
  w: () => Watched | undefined;
  campaign: () => Campaign | undefined;
  onClose: () => void;
  onFold: (top: number) => void;
  onScale: (by: number) => void;
}) {
  // the height of what shows folded (the area and its short guide), for the window to be as tall
  let top = 0;
  // in the Labyrinth: the day's layout in place of the area's map
  const lab = labOf(props.w);
  const area = () => {
    const h = props.here();
    const c = props.campaign();
    return h && c ? c.areas[h.id] : undefined;
  };
  const mini = () => {
    const g = props.here()?.guide;
    return textIn(g?.mini?.text ?? g?.objective, lang());
  };
  const direction = () => {
    const g = props.here()?.guide;
    const d = g?.mini?.direction ?? g?.direction;
    return d && d !== "none" ? ARROWS[d] : "";
  };
  // the act as it stands: the story's next area, what this one gives that stays with the character, what was passed by
  const plan = computed(() => {
    const h = props.here();
    const c = props.campaign();
    const run = props.w() && runOf(props.w()!.progress);
    const f = c && facts()?.[c.game];
    const at = h && c && c.areas[h.id];
    if (!f || !at || at.gone) return undefined;
    const id = placeOf(c, h.id);
    const all = planAct(c, f, at.act, id, placesOf(c, [...(run?.visited ?? []), id]), !!run);
    const lasting = all.lasting.filter((l) => rewardKinds().has(l.reward.kind));
    return { next: all.next && nameIn(c.areas[all.next].name, lang()), way: wayTo(c, all, id), gives: lasting.filter((l) => l.area === id), missed: lasting.filter((l) => all.missed.has(l.area)) };
  });
  const areaName = (id: string) => nameIn(props.campaign()!.areas[id].name, lang());
  const note = () => {
    const h = props.here();
    const c = props.campaign();
    return h && c ? noteOn(c.game, h.id) : "";
  };
  return (
    <View class="flex-1 gap-1.5 p-2.5" desktop={{ windowDrag: true }}>
      {/* the backdrop alone fades: the text and the map stay as they are over the game */}
      <View class="absolute inset-0 rounded-(--radius) bg-background" style={{ opacity: levelingSettings().overlayOpacity }} />
      <View class="gap-1.5" onLayout={(e) => (top = e.bounds.size.height)}>
      <View class="flex-row items-center gap-2">
        <Text class="flex-1 truncate text-sm text-gold">{area() ? nameIn(area()!.name, lang()) : ((props.here() && labAreaName(props.here()!.id, lang())) ?? t("leveling.noArea"))}</Text>
        <IconButton icon="minus" size="sm" label={t("leveling.overlaySmaller")} onPress={() => props.onScale(1 / SCALE_STEP)} />
        <IconButton icon="plus" size="sm" label={t("leveling.overlayLarger")} onPress={() => props.onScale(SCALE_STEP)} />
        <IconButton
          icon={levelingSettings().overlayMap ? "chevron-up" : "chevron-down"}
          size="sm"
          label={t(levelingSettings().overlayMap ? "leveling.foldMap" : "leveling.unfoldMap")}
          onPress={() => props.onFold(top)}
        />
        <IconButton icon="x" size="sm" label={t("leveling.overlayClose")} onPress={props.onClose} />
      </View>
      <WatchLine w={props.w} campaign={props.campaign} />
      <If when={mini()}>
        {(m) => (
          <View class="flex-row items-start gap-2">
            <If when={direction()}>
              <Text class="text-3xl text-foreground">{direction()}</Text>
            </If>
            <GuideText text={m()} campaign={props.campaign()} facts={facts()?.[props.campaign()!.game]} picture={24} class="flex-1" />
          </View>
        )}
      </If>
      <Each of={plan()?.gives ?? []}>{(l) => <RewardLine game={props.campaign()!.game} reward={l().reward} size={24} plain />}</Each>
      <If when={plan()?.next}>{(n) => <Text class="text-sm font-semibold text-foreground" testID="overlay-next">{`${t("leveling.next")}: ${n()}`}</Text>}</If>
      <If when={plan()?.way}>{(how) => <Text class="text-xs text-muted-foreground">{how()}</Text>}</If>
      <Each of={plan()?.missed ?? []}>{(l) => <Text class="text-sm text-warning">{`${t("leveling.missed")}: ${areaName(l().area)} · ${nameIn(l().reward.text, lang())}`}</Text>}</Each>
      <If when={note()}>{(n) => <Text class="text-sm text-foreground">{n()}</Text>}</If>
      <If when={lab.inside()}>
        <LabWhere lab={lab} />
      </If>
      </View>
      <If when={levelingSettings().overlayMap && props.here() && props.campaign()}>
        <If
          when={lab.inside()}
          else={<AreaMap game={props.campaign()!.game} id={props.here()!.id} seed={props.here()!.seed} fill clear={levelingSettings().overlayClear} />}
        >
          <LabOverlay lab={lab} />
        </If>
      </If>
      {/* a frameless window resizes by its edges and corners only */}
      <View class="absolute inset-y-3 left-0 w-1.5" desktop={{ windowResize: "left" }} />
      <View class="absolute inset-y-3 right-0 w-1.5" desktop={{ windowResize: "right" }} />
      <View class="absolute inset-x-3 top-0 h-1.5" desktop={{ windowResize: "top" }} />
      <View class="absolute inset-x-3 bottom-0 h-1.5" desktop={{ windowResize: "bottom" }} />
      <View class="absolute bottom-0 left-0 size-3" desktop={{ windowResize: "bottomLeft" }} />
      <View class="absolute bottom-0 right-0 size-3" desktop={{ windowResize: "bottomRight" }} />
    </View>
  );
}

/** How much larger or smaller the overlay gets at a press or a hotkey. */
const SCALE_STEP = 1.2;
/** The overlay's hotkeys, held while it is open: larger, smaller (the game's own keys rarely use Alt with these). */
export const OVERLAY_LARGER = "alt+=";
export const OVERLAY_SMALLER = "alt+-";

/** How often the window in front is asked for, while the overlay follows the game. */
const FRONT_MS = 500;

/** The overlay window, open while the setting says: always above the game, where the player left it. */
export function Overlay(props: { here: () => Here | null; w: () => Watched | undefined; campaign: () => Campaign | undefined }): JSX.Element {
  const close = () => changeLevelingSettings({ overlay: false });
  // opened and closed as the setting says, out of the page's tree: a window of its own
  let win: WindowRef | null = null;
  // folded, the window is as tall as the area and its short guide; unfolded, as tall as it was
  const fold = (top: number) => {
    const s = levelingSettings();
    const height = win?.state()?.bounds.size.height;
    if (s.overlayMap) {
      changeLevelingSettings({ overlayMap: false, overlayHeight: height ?? s.overlayHeight });
      win?.setBounds({ size: { height: Math.ceil(top) + 20 } });
    } else {
      changeLevelingSettings({ overlayMap: true });
      win?.setBounds({ size: { height: s.overlayHeight } });
    }
  };
  // larger or smaller as a whole, from its top left; folded, only as wide
  const scale = (by: number) => {
    const b = win?.state()?.bounds.size;
    if (!b) return;
    const width = Math.round(Math.min(1800, Math.max(260, b.width * by)));
    const by2 = width / b.width;
    if (!levelingSettings().overlayMap) {
      win?.setBounds({ size: { width } });
      return;
    }
    const height = Math.round(Math.min(1800, Math.max(200, b.height * by2)));
    win?.setBounds({ size: { width, height } });
    changeLevelingSettings({ overlayHeight: height });
  };
  const hotkeys = (on: boolean) => {
    if (on) {
      void GlobalShortcut.register(OVERLAY_LARGER, () => scale(SCALE_STEP)).catch(() => false);
      void GlobalShortcut.register(OVERLAY_SMALLER, () => scale(1 / SCALE_STEP)).catch(() => false);
    } else {
      GlobalShortcut.unregister(OVERLAY_LARGER);
      GlobalShortcut.unregister(OVERLAY_SMALLER);
    }
  };
  effect(() => {
    const on = levelingSettings().overlay;
    untracked(() => {
      if (on && !win) {
        hotkeys(true);
        win = Window.open(() => (
          <DragsWindow>
            <OverlayContent here={props.here} w={props.w} campaign={props.campaign} onClose={close} onFold={fold} onScale={scale} />
          </DragsWindow>
        ), {
          id: "leveling-overlay",
          kind: "panel",
          title: "POBT",
          defaultSize: { width: 520, height: 640 },
          restoreBounds: true,
          level: "floating",
          frame: "none",
          transparent: true,
          shadow: false,
          taskbar: false,
          focusable: false,
          activate: false,
          resizable: true,
        });
        win.on("close", () => {
          win = null;
          hotkeys(false);
          if (levelingSettings().overlay) close();
        });
      } else if (!on && win) {
        const w = win;
        win = null;
        hotkeys(false);
        w.close();
      }
    });
  });
  // hidden while another program is in front of the game, when asked; POBT's own windows leave it as it is over the game
  let hidden = false;
  const show = (on: boolean) => {
    if (on !== hidden) return;
    hidden = !on;
    if (on) win?.show();
    else win?.hide();
  };
  effect(() => {
    const { overlay, overlayFollow } = levelingSettings();
    if (!overlay) hidden = false;
    if (!overlay || !overlayFollow) {
      show(true);
      return;
    }
    let on = true;
    const look = async () => {
      const front = await Pob.priceFront();
      if (on) show(front !== "");
    };
    void look();
    const timer = setInterval(look, FRONT_MS);
    cleanup(() => {
      on = false;
      clearInterval(timer);
    });
  });
  return <View class="absolute" />;
}

/** The switches of the overlay and the voice. */
export function LevelingSwitches() {
  return (
    <View class="flex-row items-center gap-4">
      <Toggle label={t("leveling.overlay")} checked={levelingSettings().overlay} onChange={(v: boolean) => changeLevelingSettings({ overlay: v })} />
      <Popover trigger={<IconButton icon="settings" size="sm" label={t("leveling.overlaySettings")} testID="leveling-overlay-settings" />} align="end" class="w-80 gap-3 p-4">
        <FieldRow label={t("leveling.voice")}>
          <Toggle hideLabel label={t("leveling.voice")} checked={levelingSettings().voice} onChange={(v: boolean) => changeLevelingSettings({ voice: v })} />
        </FieldRow>
        <FieldRow label={t("leveling.opacity")}>
          <View class="w-32">
            <Slider label={t("leveling.opacity")} min={0} max={1} step={0.05} value={levelingSettings().overlayOpacity} onChange={(v) => changeLevelingSettings({ overlayOpacity: v })} />
          </View>
        </FieldRow>
        <FieldRow label={t("leveling.overlayClear")}>
          <Toggle hideLabel label={t("leveling.overlayClear")} checked={levelingSettings().overlayClear} onChange={(v: boolean) => changeLevelingSettings({ overlayClear: v })} />
        </FieldRow>
        {/* only Windows tells whose window is in front */}
        <If when={platform.os === "windows"}>
          <FieldRow label={t("leveling.overlayFollow")} hint={t("leveling.overlayFollowHint")}>
            <Toggle hideLabel label={t("leveling.overlayFollow")} checked={levelingSettings().overlayFollow} onChange={(v: boolean) => changeLevelingSettings({ overlayFollow: v })} />
          </FieldRow>
        </If>
      </Popover>
    </View>
  );
}


// ---- the maps of an area's layouts: Exile UI's pictures (layouts.ts), as the game draws its map

/** The pictures picked of each instance of an area ("poe2:G1_2:<seed>"), from the start down: the same on the page and
 * in the overlay, and the same again in the same instance (a portal back); a new instance starts over. */
const picks = signal<Record<string, string[]>>({});

// A turn's classes, whole so the styles see them: a quarter turn each, the mirror before it.
const ROTATIONS = ["", "rotate-90", "rotate-180", "-rotate-90"];
const turnClass = (turn?: MapTurn) => [ROTATIONS[(turn?.r ?? 0) % 4], turn?.m ? "-scale-x-100" : ""].filter(Boolean).join(" ") || undefined;

/** The most a picture is enlarged, and the most of the page's height the whole layout takes. */
const MOST = 1;
const TALLEST = 320;

/** The whole layout on the page: only what is drawn (layouts.ts `fitLayoutPicture`), `width` across at most, no taller
 * than `TALLEST`. */
function WholePicture(props: { game: LayoutGame; file: string; width: number; label: string; turn?: MapTurn }) {
  const fit = resource(
    () => props.file,
    () => fitLayoutPicture(props.game, props.file),
  );
  /** The picture from where it came, once its file would not show. */
  const fallback = signal<{ file: string; picture: FitPicture } | null>(null);
  const shown = () => (fallback()?.file === props.file ? fallback()!.picture : fit());
  const failed = () => {
    const file = props.file;
    if (fallback()?.file === file) return;
    dropLayoutPicture(props.game, file);
    void fitLayoutPicture(props.game, file).then((picture) => fallback.set({ file, picture }));
  };
  const box = (p: FitPicture) => {
    const aside = (props.turn?.r ?? 0) % 2 === 1;
    const [w, h] = aside ? [p.height, p.width] : [p.width, p.height];
    const by = Math.min(MOST, (props.width - 2) / w, TALLEST / h);
    return { width: Math.round(w * by), height: Math.round(h * by), across: Math.round(p.width * by), tall: Math.round(p.height * by) };
  };
  return (
    <If when={shown()} else={<Spinner size="sm" />}>
      {(p) => (
        <View class="gap-1">
          <View class="items-center justify-center overflow-hidden rounded-sm border border-border bg-black" style={{ width: box(p()).width + 2, height: box(p()).height + 2 }}>
            <Image src={p().src} class={`shrink-0 ${turnClass(props.turn) ?? ""}`} style={{ width: box(p()).across, height: box(p()).tall }} accessibilityLabel={props.label} onError={failed} />
          </View>
          <If when={p().rough}>
            <Text class="text-xs text-muted-foreground">{t("leveling.mapRough")}</Text>
          </If>
        </View>
      )}
    </If>
  );
}

/** One of Exile UI's pictures, fitted in `size`, shown from its file once kept: on the page cut to what is drawn. */
function LayoutPicture(props: { game: LayoutGame; file: string; size: number; label: string; turn?: MapTurn; clear?: boolean; asIs?: boolean }) {
  const src = resource(
    () => `${props.clear ? "clear:" : ""}${props.file}`,
    async () => (props.clear ? clearLayoutPicture(props.game, props.file) : props.asIs ? layoutPicture(props.game, props.file) : (await fitLayoutPicture(props.game, props.file)).src),
  );
  const fallback = signal<string | null>(null);
  return (
    <View class={`items-center justify-center rounded-sm ${props.clear ? "" : "border border-border bg-black"}`} style={{ width: props.size, height: props.size }}>
      <If when={fallback() ?? src()} else={<Spinner size="sm" />}>
        {(s) => (
          <Image
            src={s()}
            class={turnClass(props.turn)}
            style={{ width: props.size - 2, height: props.size - 2, objectFit: "contain" }}
            accessibilityLabel={props.label}
            onError={() => !fallback() && fallback.set(dropLayoutPicture(props.game, props.file))}
          />
        )}
      </If>
    </View>
  );
}

/** How many columns `n` squares are laid in, to be as large as `width` × `height` lets them (`height` 0: no limit,
 * three at most to a row). */
function columnsFor(n: number, width: number, height: number, gap: number): { cols: number; side: number } {
  if (!height) {
    const cols = n <= 2 ? n : n === 4 ? 2 : Math.min(3, n);
    return { cols, side: Math.floor((width - (cols - 1) * gap) / cols) };
  }
  let best = { cols: 1, side: 0 };
  for (let cols = 1; cols <= n; cols++) {
    const rows = Math.ceil(n / cols);
    const side = Math.floor(Math.min((width - (cols - 1) * gap) / cols, (height - (rows - 1) * gap) / rows));
    if (side > best.side) best = { cols, side };
  }
  return best;
}

/** An area's map: Exile UI's pictures of what the area may look like, as large as the room lets them. While the
 * layout is not known, the pictures to tell it by (what the map looks like near where the player came in, then further
 * in), each pressed when it looks like the player's own; then the whole layout. `fill`: as large as the room it is
 * given (the overlay's, the big view's); otherwise as wide as it is given. */
export function AreaMap(props: { game: LayoutGame; id: string; seed?: number; fill?: boolean; clear?: boolean; onExpand?: () => void }) {
  effect(() => {
    const game = props.game;
    // a failure is retried when asked: heard here, the page's map and the overlay's would have each other ask for ever
    untracked(() => loadLayouts(game));
  });
  const area = () => areaLayouts(props.game, props.id);
  effect(() => {
    const a = area();
    if (a) later(() => prefetchArea(props.game, a));
  });
  const key = () => `${props.game}:${props.id}:${props.seed ?? 0}`;
  // the overlay is moved by its pictures too, those to choose among as well
  const desktop = windowDrag();
  const step = () => (area() ? stepOf(area()!, picks()[key()] ?? []) : null);
  const choose = (names: string[]) => picks.set({ ...picks(), [key()]: names });
  // The game's map may face another way than Exile UI drew it: the player turns and mirrors the area's pictures,
  // kept for the area (every visit, the overlay and the big view alike).
  const turnKey = () => `${props.game}:${props.id}`;
  const turn = (): MapTurn => levelingSettings().mapTurns?.[turnKey()] ?? { r: 0, m: false };
  const setTurn = (t: MapTurn) => {
    const all = { ...(levelingSettings().mapTurns ?? {}) };
    if (t.r % 4 === 0 && !t.m) delete all[turnKey()];
    else all[turnKey()] = { r: t.r % 4, m: t.m };
    changeLevelingSettings({ mapTurns: all });
  };
  const notes = signal(false);
  const room = signal({ width: 0, height: 0 });
  const GAP = 6;
  const grid = () => {
    const s = step();
    const n = notes() || !s || s.layout ? 1 : s.choices.length;
    return columnsFor(n, room().width, props.fill ? room().height : 0, GAP);
  };
  const where = () =>
    step()!
      .path.map((n) => n.name)
      .join(" › ");
  const status = (
    <If
      when={layoutsLoading(props.game)}
      else={
        <If when={layoutsFailure(props.game)} else={<Text class="text-xs text-muted-foreground">{t("leveling.noMap")}</Text>}>
          {(why) => (
            <View class="items-start gap-2">
              <Text class="text-xs text-destructive">{t("leveling.mapFailed", { why: why() })}</Text>
              <Button size="sm" variant="outline" icon="refresh-cw" label={t("leveling.mapRetry")} onPress={() => retryLayouts(props.game)} />
            </View>
          )}
        </If>
      }
    >
      <View class="flex-row items-center gap-2">
        <Spinner size="sm" />
        <Text class="text-xs text-muted-foreground">{t("leveling.mapLoading")}</Text>
      </View>
    </If>
  );
  const shown = (s: () => LayoutStep) => {
    const choices = (
      <View class="flex-row flex-wrap justify-center" style={{ gap: GAP }} role="list" accessibilityLabel={t("leveling.mapPick")}>
        <Each of={s().choices} key={(n) => n.file}>
          {(n, i) => (
            <View
              role="button"
              desktop={desktop}
              accessibilityLabel={t("leveling.mapChoice", { n: i() + 1 })}
              testID={`layout-${n().name}`}
              onPress={() => choose(pickOf(s(), n()))}
              class="rounded-sm border-2 border-transparent hover:border-primary"
            >
              <LayoutPicture game={props.game} file={n().file} size={grid().side - 4} label={t("leveling.mapChoice", { n: i() + 1 })} turn={turn()} clear={props.clear} />
              <View class="absolute left-1 top-1 min-w-5 items-center rounded-sm bg-primary px-1">
                <Text class="text-xs font-semibold tabular-nums text-primary-foreground">{String(i() + 1)}</Text>
              </View>
            </View>
          )}
        </Each>
      </View>
    );
    const layout = (
      <If when={s().layout} else={choices}>
        {(l) => (
          <View class="items-center" testID="layout-whole" desktop={desktop} onPress={props.fill ? undefined : props.onExpand}>
            <If when={!props.fill} else={<LayoutPicture game={props.game} file={l().file} size={grid().side} label={t("leveling.map")} turn={turn()} clear={props.clear} />}>
              <WholePicture game={props.game} file={l().file} width={room().width} label={t("leveling.map")} turn={turn()} />
            </If>
          </View>
        )}
      </If>
    );
    return (
      <If when={notes() ? area()!.notes : null} else={layout}>
        {(file) => (
          <View class="items-center" desktop={desktop} onPress={() => notes.set(false)}>
            <LayoutPicture game={props.game} file={file()} size={grid().side} label={t("leveling.mapNotes")} asIs />
          </View>
        )}
      </If>
    );
  };
  return (
    <If when={step()} else={status}>
      {(s) => (
        <View class={props.fill ? "flex-1 gap-1.5" : "gap-2"} testID="layout-map">
          <View class="flex-row items-center gap-1.5">
            <Text class="flex-1 text-xs text-muted-foreground" testID="layout-where">
              {notes()
                ? t("leveling.mapNotes")
                : s().layout
                  ? t("leveling.mapLayout", { n: where() })
                  : s().path.length
                    ? t("leveling.mapPickFurther")
                    : t("leveling.mapPick")}
            </Text>
            <If when={!notes() && backOf(area()!, s()).length < s().path.length}>
              <IconButton icon="chevron-left" size="sm" label={t("leveling.mapBack")} testID="layout-back" onPress={() => choose(backOf(area()!, s()))} />
            </If>
            <If when={!notes()}>
              <If when={turn().r || turn().m}>
                <Text class="text-xs tabular-nums text-muted-foreground" testID="layout-turn">
                  {t("leveling.mapTurned", { deg: turn().r * 90, mirror: turn().m ? t("leveling.mapMirrored") : "" })}
                </Text>
              </If>
              <IconButton icon="rotate-cw" size="sm" label={t("leveling.mapRotate")} testID="layout-rotate" onPress={() => setTurn({ ...turn(), r: turn().r + 1 })} />
              <IconButton icon="flip-horizontal" size="sm" selected={turn().m} label={t("leveling.mapFlip")} testID="layout-flip" onPress={() => setTurn({ ...turn(), m: !turn().m })} />
            </If>
            <If when={area()!.notes}>
              <IconButton icon="info" size="sm" selected={notes()} label={t("leveling.mapNotes")} testID="layout-notes" onPress={() => notes.set(!notes())} />
            </If>
            <If when={props.onExpand}>
              <IconButton icon="maximize" size="sm" label={t("leveling.mapBig")} testID="layout-big" onPress={() => props.onExpand?.()} />
            </If>
          </View>
          <View class={props.fill ? "min-h-32 flex-1" : ""} onLayout={(e) => room.set({ width: e.bounds.size.width, height: e.bounds.size.height })}>
            <If when={grid().side > 0}>{shown(s)}</If>
          </View>
        </View>
      )}
    </If>
  );
}

// ---- what the marks on Exile UI's pictures say: its own (the squares, their frames and dots, the lines) and the game's
// map icons it puts in them, each drawn here small as it looks, with words

/** A square as Exile UI frames a place: its ground and frame say how needed it is, its dots the order. */
function Square(props: { ground: string; frame: string; dots?: number; children?: JSX.Element }) {
  return (
    <View class="size-4 items-center justify-center rounded-[3px] border" style={{ backgroundColor: props.ground, borderColor: props.frame }}>
      {props.children ?? (props.dots ? <Text class="text-[7px] leading-none text-white">{"•".repeat(props.dots)}</Text> : null)}
    </View>
  );
}

/** A door of the game's map (an area's way out): an orange arch. */
const Door = () => <View class="h-2.5 w-2 rounded-t-full bg-[#e8642a]" />;

const Line = (props: { color: string; dotted?: boolean }) => (
  <If when={props.dotted} else={<View class="h-0.5 w-4 rounded-full" style={{ backgroundColor: props.color }} />}>
    <Text class="text-[10px] font-bold leading-none tracking-[-1px]" style={{ color: props.color }}>
      {"••••"}
    </Text>
  </If>
);

const Mark = (props: { color: string; children: string }) => (
  <Text class="w-4 text-center text-xs font-bold leading-none" style={{ color: props.color }}>
    {props.children}
  </Text>
);

const PURPLE = "#2e0a33";
const PURPLE_FRAME = "#e8d8ec";
const GREY = "#3a3a3a";

type LegendKey = "entrance" | "point" | "optional" | "alternative" | "exit" | "boss" | "waypoint" | "checkpoint" | "quest" | "somewhere" | "route" | "edge" | "road";

const item = (mark: JSX.Element, key: LegendKey) => (
  <View class="flex-row items-center gap-1.5">
    <View class="w-4 items-center">{mark}</View>
    <Text class="text-xs text-muted-foreground">{t(`leveling.legend.${key}`)}</Text>
  </View>
);

/** The marks a map is read by, always under it: where to come in, go, fight and travel. */
export function MapKey() {
  return (
    <View class="flex-row flex-wrap gap-x-4 gap-y-1" testID="map-key">
      {item(
        <Square ground={PURPLE} frame={PURPLE_FRAME}>
          <Text class="text-[10px] leading-none text-white">⇥</Text>
        </Square>,
        "entrance",
      )}
      {item(
        <Square ground={PURPLE} frame={PURPLE_FRAME}>
          <Door />
        </Square>,
        "exit",
      )}
      {item(<Mark color="#e0b040">☠</Mark>, "boss")}
      {item(<Mark color="#8fb4ff">✦</Mark>, "waypoint")}
      {item(<Square ground={PURPLE} frame={PURPLE_FRAME} dots={1} />, "point")}
    </View>
  );
}

/** The other kinds of mark on Exile UI's pictures, and what each says. */
export function MapLegend() {
  return (
    <View class="flex-row flex-wrap gap-x-3 gap-y-1" testID="map-legend">
      {item(<Square ground={GREY} frame="#d0d0d0" dots={1} />, "optional")}
      {item(<Square ground="#1d4a1d" frame="#d8e070" />, "alternative")}
      {item(<Mark color="#6fc8ff">♦</Mark>, "checkpoint")}
      {item(<Mark color="#f0d020">!</Mark>, "quest")}
      {item(<View class="size-3.5 rounded-full bg-[#b4501e]" />, "somewhere")}
      {item(<Line color="#33dd33" />, "route")}
      {item(<Line color="#33dd33" dotted />, "edge")}
      {item(<Line color="#e8642a" />, "road")}
    </View>
  );
}

/** The area's map, on the page, where there is one: Exile UI's pictures, and the same big in a window of its own when asked. */
export function MapCard(props: { w: Watched; campaign: Campaign; area: string | null }) {
  const area = () => (props.area ? { id: props.area, seed: 0 } : props.w.progress.area);
  const big = signal(false);
  effect(() => loadLayouts(props.campaign.game));
  // an area with no picture of its layout has no card
  return (
    <If when={area() && areaLayouts(props.campaign.game, area()!.id) !== null}>
      <Card title={t("leveling.map")} class="min-w-[400px] flex-1" bodyClass="p-4 gap-3" testID="leveling-map">
        <If when={area()}>
          {(a) => (
            <>
              <AreaMap game={props.campaign.game} id={a().id} seed={a().seed} onExpand={() => big.set(true)} />
              <MapKey />
              <Fold title={t("leveling.mapHelp")} testID="map-help">
                <Text class="text-sm text-muted-foreground">{t("leveling.mapHint")}</Text>
                <If when={props.campaign.game === "poe2"}>
                  <Text class="text-sm text-muted-foreground" testID="map-hint-poe2">{t("leveling.mapHintPoe2")}</Text>
                </If>
                <MapLegend />
              </Fold>
              <Modal open={big()} onOpenChange={(o) => big.set(o)} title={t("leveling.map")} class="h-[820px] w-[960px]">
                <View class="h-[740px] min-h-0 shrink">
                  <AreaMap game={props.campaign.game} id={a().id} seed={a().seed} fill />
                </View>
              </Modal>
            </>
          )}
        </If>
      </Card>
    </If>
  );
}
