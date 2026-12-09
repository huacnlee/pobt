// The guide to the area the player is in (poenavi's, translated), the player's own note on it, and the overlay: a small
// window over the game with the area, the experience, the run's time and the guide's short form (poenavi's みになび).
import { Canvas, type CanvasRenderingContext2D, computed, effect, type JSX, Path2D, signal, Text, untracked, View } from "nsh";
import { Window, type WindowRef } from "nsh/desktop";
import { Pob } from "pobt/native";
import { t } from "nsh/i18n";
import { Badge, type BadgeTone, Card, IconButton, Modal, Segmented, Slider, Switch, TextArea } from "../ui";
import { tx } from "../market/data/i18n";
import { language } from "../editor/i18n";
import { type Campaign, type Lang, nameIn } from "./core/campaign";
import { ARROWS, type Guide, type GuideFile, guideFor, MARKS, pieces, plainText, ROUTES, textIn } from "./core/guide";
import { played, type Run } from "./core/progress";
import { xpMultiplier, xpRating } from "./core/xp";
import { changeLevelingSettings, levelingSettings, noteOf, setNote } from "./settings";
import { type LayoutMap, layouts, now, type Watched } from "./store";

const lang = (): Lang => (language() ?? "en") as Lang;

/** A time taken, `1:02:03`. */
function duration(ms: number): string {
  const s = Math.max(0, Math.floor(ms / 1000));
  const p = (n: number) => String(n).padStart(2, "0");
  const h = Math.floor(s / 3600);
  return h ? `${h}:${p(Math.floor(s / 60) % 60)}:${p(s % 60)}` : `${Math.floor(s / 60)}:${p(s % 60)}`;
}

/** Where the player is in a log, and the guide to it. */
export interface Here {
  id: string;
  level: number;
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
  const route = ownAct ? levelingSettings().routes[ownAct] : undefined;
  const guide = file ? guideFor(file, area.id, act, visit, new Set(run?.flags ?? []), route) : null;
  return { id: area.id, level: area.level, act, visit, guide };
}

/** A guide's text: its lines, colours (poenavi's, game-like on the dark theme) and marks. */
export function GuideText(props: { text: string; class?: string }) {
  const lines = () => {
    const out: ReturnType<typeof pieces>[] = [[]];
    for (const p of pieces(props.text)) {
      if ("br" in p) out.push([]);
      else out.at(-1)!.push(p);
    }
    return out;
  };
  return (
    <View class={`gap-0.5 ${props.class ?? ""}`}>
      <Each of={lines()}>
        {(line) => (
          <Text class="text-sm text-foreground">
            <Each of={line()}>
              {(p) => {
                const x = p();
                return "mark" in x ? (
                  <Text class="text-primary">{`${MARKS[x.mark]} `}</Text>
                ) : (
                  <Text style={"color" in x && x.color && x.color.toLowerCase() !== "#ffffff" ? { color: x.color } : undefined}>{"text" in x ? x.text : ""}</Text>
                );
              }}
            </Each>
            {line().length ? "" : " "}
          </Text>
        )}
      </Each>
    </View>
  );
}

/** The guide to the area the player is in: what to do, which way, the layout, tips; the route of an act with two. */
export function GuideCard(props: { w: Watched; campaign: Campaign; file: GuideFile | undefined }) {
  const here = computed(() => hereOf(props.w, props.campaign, props.file));
  const ownAct = () => {
    const h = here();
    return h ? props.campaign.areas[h.id]?.act : undefined;
  };
  const routes = () => (props.campaign.game === "poe1" && ownAct() ? ROUTES[ownAct()!] : undefined);
  const section = (title: string, text: () => string) => (
    <If when={text()}>
      {(s) => (
        <View class="gap-1">
          <Text class="text-xs font-semibold text-primary">{title}</Text>
          <GuideText text={s()} />
        </View>
      )}
    </If>
  );
  return (
    <Card
      title={t("leveling.guide")}
      bodyClass="p-4 gap-3"
      testID="leveling-guide"
      actions={
        <If when={here()}>{(h) => <Badge label={h().visit > 1 ? t("leveling.visitN", { n: h().visit }) : t("leveling.visit1")} tone={h().visit > 1 ? "warning" : "neutral"} />}</If>
      }
    >
      <If when={routes()}>
        {(list) => (
          <View class="flex-row items-center gap-2">
            <Text class="text-xs text-muted-foreground">{t("leveling.routeChoice")}</Text>
            <Segmented
              label={t("leveling.routeChoice")}
              items={list().map((r) => ({ value: r, label: tx(`leveling.routes.${r}`) }))}
              value={levelingSettings().routes[ownAct()!] ?? "standard"}
              onChange={(v) => changeLevelingSettings({ routes: { ...levelingSettings().routes, [ownAct()!]: v } })}
            />
          </View>
        )}
      </If>
      <If when={here()?.guide} else={<Text class="text-sm text-muted-foreground">{here() ? t("leveling.noGuide") : t("leveling.noArea")}</Text>}>
        {(g) => (
          <View class="gap-3">
            {section(t("leveling.objective"), () => textIn(g().objective ?? g().summary, lang()))}
            <If when={g().direction && g().direction !== "none" ? ARROWS[g().direction!] : null}>
              {(arrow) => (
                <View class="flex-row items-center gap-2">
                  <Text class="text-xs font-semibold text-primary">{t("leveling.direction")}</Text>
                  <Text class="text-2xl text-foreground">{arrow()}</Text>
                </View>
              )}
            </If>
            {section(t("leveling.layout"), () => textIn(g().layout, lang()))}
            {section(t("leveling.tips"), () => textIn(g().tips, lang()))}
          </View>
        )}
      </If>
      <Text class="text-xs text-muted-foreground">{t("leveling.guideCredit")}</Text>
    </Card>
  );
}

/** The player's own note on the area they are in, kept. */
export function NoteCard(props: { w: Watched; campaign: Campaign }) {
  const id = () => props.w.progress.area?.id;
  const draft = signal("");
  effect(() => {
    const a = id();
    const g = props.campaign.game;
    untracked(() => draft.set(a ? noteOf(g, a) : ""));
  });
  return (
    <Card title={t("leveling.note")} bodyClass="p-4 gap-2" testID="leveling-note">
      <If when={id()} else={<Text class="text-sm text-muted-foreground">{t("leveling.noArea")}</Text>}>
        {(a) => (
          <>
            <Text class="text-xs text-muted-foreground">{t("leveling.noteHint", { area: nameIn(props.campaign.areas[a()]?.name, lang()) || a() })}</Text>
            <TextArea
              value={draft()}
              onChange={(v) => {
                draft.set(v);
                setNote(props.campaign.game, a(), v);
              }}
              placeholder={t("leveling.notePlaceholder")}
              accessibilityLabel={t("leveling.note")}
            />
          </>
        )}
      </If>
    </Card>
  );
}

const RATING_TONE: Record<string, BadgeTone> = { best: "primary", fine: "neutral", low: "warning", high: "warning" };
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

/** What the colours of poenavi's maps mark. */
const LEGEND: { key: "way" | "exit" | "waypoint" | "ground"; color: string }[] = [
  { key: "way", color: "#d4759b" },
  { key: "exit", color: "#d97b39" },
  { key: "waypoint", color: "#4f8fb8" },
  { key: "ground", color: "#8a90b8" },
];

/** The overlay's content: the area, its experience, the run's time, the short guide. */
function OverlayContent(props: { here: () => Here | null; w: () => Watched | undefined; campaign: () => Campaign | undefined; onClose: () => void; onFold: (top: number) => void }) {
  // the height of what shows folded (the area and its short guide), for the window to be as tall
  let top = 0;
  const area = () => {
    const h = props.here();
    const c = props.campaign();
    return h && c ? c.areas[h.id] : undefined;
  };
  const level = () => props.w()?.progress.level ?? null;
  const run = (): Run | undefined => props.w()?.progress.runs.at(-1);
  const mini = () => {
    const g = props.here()?.guide;
    return textIn(g?.mini?.text ?? g?.objective, lang());
  };
  // the area's layouts, the game picking one of them: the player tells which by its start
  const maps = () => {
    const h = props.here();
    const c = props.campaign();
    return h && c ? layoutsOf(c.game, h.id, c.areas[h.id]?.act) : [];
  };
  const mapKey = () => `${props.campaign()?.game}:${props.here()?.id}`;
  const shownMap = () => maps()[pickedOf(mapKey(), maps().length)];
  const direction = () => {
    const g = props.here()?.guide;
    const d = g?.mini?.direction ?? g?.direction;
    return d && d !== "none" ? ARROWS[d] : "";
  };
  return (
    <View class="flex-1 gap-1.5 p-2.5" desktop={{ windowDrag: true }}>
      {/* the backdrop alone fades: the text and the map stay as they are over the game */}
      <View class="absolute inset-0 rounded-(--radius) bg-background" style={{ opacity: levelingSettings().overlayOpacity }} />
      <View class="gap-1.5" onLayout={(e) => (top = e.bounds.size.height)}>
      <View class="flex-row items-center gap-2">
        <Text class="flex-1 truncate font-display text-sm text-primary">{area() ? nameIn(area()!.name, lang()) : t("leveling.noArea")}</Text>
        <If when={props.here() && level()}>
          <Badge
            label={`${props.here()!.level} · ${Math.round(xpMultiplier(level()!, props.here()!.level) * 100)}%`}
            tone={RATING_TONE[xpRating(level()!, props.here()!.level)]}
          />
        </If>
        <If when={run()}>
          <Text class="font-mono text-xs tabular-nums text-muted-foreground">{duration(played(run()!, now()))}</Text>
        </If>
        <IconButton
          icon={levelingSettings().overlayMap ? "chevron-up" : "chevron-down"}
          size="sm"
          label={t(levelingSettings().overlayMap ? "leveling.foldMap" : "leveling.unfoldMap")}
          onPress={() => props.onFold(top)}
        />
        <IconButton icon="x" size="sm" label={t("leveling.overlayClose")} onPress={props.onClose} />
      </View>
      <If when={mini()}>
        {(m) => (
          <View class="flex-row items-start gap-2">
            <If when={direction()}>
              <Text class="text-3xl text-primary">{direction()}</Text>
            </If>
            <GuideText text={m()} class="flex-1" />
          </View>
        )}
      </If>
      </View>
      <If when={levelingSettings().overlayMap}>
      <If when={shownMap()} else={<If when={props.here()}><Text class="text-xs text-muted-foreground">{t("leveling.noMap")}</Text></If>}>
        {(m) => (
          <>
            <If when={maps().length > 1}>
              <View class="flex-row items-center gap-1.5">
                <Text class="text-[11px] text-muted-foreground">{t("leveling.layoutLabel")}</Text>
                <LayoutPicker area={mapKey()} n={maps().length} bare />
              </View>
            </If>
            <LayoutCanvas map={m()} fill class="min-h-32 w-full flex-1 rounded-sm" />
            <View class="flex-row flex-wrap items-center gap-3">
              <Each of={LEGEND}>
                {(l) => (
                  <View class="flex-row items-center gap-1">
                    <View class="size-2 rounded-full" style={{ backgroundColor: l().color }} />
                    <Text class="text-[11px] text-muted-foreground">{t(`leveling.legend.${l().key}`)}</Text>
                  </View>
                )}
              </Each>
            </View>
          </>
        )}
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
  effect(() => {
    const on = levelingSettings().overlay;
    untracked(() => {
      if (on && !win) {
        win = Window.open(() => <OverlayContent here={props.here} w={props.w} campaign={props.campaign} onClose={close} onFold={fold} />, {
          id: "leveling-overlay",
          kind: "panel",
          title: "POBT",
          defaultSize: { width: 460, height: 480 },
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
          if (levelingSettings().overlay) close();
        });
      } else if (!on && win) {
        const w = win;
        win = null;
        w.close();
      }
    });
  });
  return <View />;
}

/** The switches of the overlay and the voice. */
export function LevelingSwitches() {
  return (
    <View class="flex-row items-center gap-4">
      <Switch label={t("leveling.overlay")} checked={levelingSettings().overlay} onChange={(v: boolean) => changeLevelingSettings({ overlay: v })} />
      <If when={levelingSettings().overlay}>
        <View class="w-48 flex-row items-center gap-2">
          <Text class="text-xs text-muted-foreground">{t("leveling.opacity")}</Text>
          <View class="flex-1">
            <Slider label={t("leveling.opacity")} min={0} max={1} step={0.05} value={levelingSettings().overlayOpacity} onChange={(v) => changeLevelingSettings({ overlayOpacity: v })} />
          </View>
        </View>
      </If>
      <Switch label={t("leveling.voice")} checked={levelingSettings().voice} onChange={(v: boolean) => changeLevelingSettings({ voice: v })} />
    </View>
  );
}


// ---- the maps of an area's layouts

const paths = new WeakMap<LayoutMap, Path2D[]>();
const pathsOf = (m: LayoutMap) => paths.get(m) ?? (paths.set(m, m.layers.map((l) => new Path2D(l.d))), paths.get(m)!);

/** Draws a layout fitted in `width` × `height`, centred: the walkable ground lit and outlined over a dark field (the
 * picture's own ground being near black, lost small or over the game), then the way and the marks over it, drawn
 * as thick on the screen however small the map is. `bare`: no field, the overlay's backdrop under it. */
function drawLayout(cx: CanvasRenderingContext2D, m: LayoutMap, width: number, height: number, bare = false) {
  const s = Math.min(width / m.w, height / m.h);
  const px = (n: number) => n / s;
  cx.save();
  cx.translate((width - m.w * s) / 2, (height - m.h * s) / 2);
  cx.scale(s, s);
  if (!bare) {
    cx.fillStyle = "#0c0e16";
    cx.fillRect(0, 0, m.w, m.h);
  }
  cx.lineJoin = "round";
  cx.lineCap = "round";
  pathsOf(m).forEach((p, i) => {
    if (i === 0) {
      cx.fillStyle = "#3d4260";
      cx.fill(p, "evenodd");
      cx.strokeStyle = "#8a90b8";
      cx.lineWidth = px(1);
      cx.stroke(p);
      return;
    }
    cx.fillStyle = m.layers[i].c;
    cx.fill(p, "evenodd");
    cx.strokeStyle = m.layers[i].c;
    cx.lineWidth = px(2);
    cx.stroke(p);
  });
  cx.restore();
}

/** A layout drawn, as wide as it is given, as tall as its proportions; `fill`: fitted in the room it is given (the
 * overlay's, which a press anywhere drags). */
export function LayoutCanvas(props: { map: LayoutMap; class?: string; fill?: boolean; onPress?: () => void }) {
  return (
    <Canvas
      class={props.class ?? "w-full"}
      style={props.fill ? undefined : { aspectRatio: props.map.w / props.map.h }}
      desktop={props.fill ? { windowDrag: true } : undefined}
      accessibilityLabel={t("leveling.map")}
      onPress={props.onPress}
      draw={(cx, area) => drawLayout(cx, props.map, area.width, area.height, props.fill)}
    />
  );
}

/** The layouts of the area the player is in, of the route chosen of its act (the usual's when it has none). */
export function layoutsOf(game: "poe1" | "poe2", id: string | undefined, act: string | undefined): LayoutMap[] {
  const file = layouts()?.[game];
  if (!file || !id) return [];
  const byRoute = file.areas[id];
  if (!byRoute) return [];
  const route = act ? levelingSettings().routes[act] : undefined;
  return ((route && byRoute[route]) || byRoute[""] || Object.values(byRoute)[0] || []).map((n) => file.maps[n]);
}

/** The layout the player told is theirs, by area ("poe1:1_1_2"), the same on the page and in the overlay. */
const pickedLayouts = signal<Record<string, number>>({});
const pickedOf = (key: string, n: number) => Math.min(pickedLayouts()[key] ?? 0, Math.max(n - 1, 0));
const pick = (key: string, i: number) => pickedLayouts.set({ ...pickedLayouts(), [key]: i });

/** The buttons of an area's layouts, the one shown pressed; `bare`: small numbers on a see-through strip, for the
 * overlay over the game. */
function LayoutPicker(props: { area: string; n: number; bare?: boolean }) {
  if (props.bare)
    return (
      <View role="tablist" accessibilityLabel={t("leveling.map")} class="flex-row rounded-sm bg-foreground/10">
        <Each of={Array.from({ length: props.n }, (_, i) => i)}>
          {(i) => {
            const on = () => pickedOf(props.area, props.n) === i();
            return (
              <View
                role="tab"
                accessibilityState={{ selected: on() }}
                testID={`layout-${i() + 1}`}
                onPress={() => pick(props.area, i())}
                class={`h-5 min-w-5 items-center justify-center rounded-sm px-1 ${on() ? "bg-primary/30" : "hover:bg-foreground/10"}`}
              >
                <Text class={`text-[11px] tabular-nums ${on() ? "font-medium text-primary" : "text-muted-foreground"}`}>{String(i() + 1)}</Text>
              </View>
            );
          }}
        </Each>
      </View>
    );
  return (
    <Segmented
      label={t("leveling.map")}
      items={Array.from({ length: props.n }, (_, i) => ({ value: String(i), label: String(i + 1), testID: `layout-${i + 1}` }))}
      value={String(pickedOf(props.area, props.n))}
      onChange={(v) => pick(props.area, Number(v))}
    />
  );
}

/** The area's layouts: the ones it may have (the game picks one), each shown big when pressed. */
export function MapCard(props: { w: Watched; campaign: Campaign }) {
  const id = () => props.w.progress.area?.id;
  const list = () => layoutsOf(props.campaign.game, id(), id() ? props.campaign.areas[id()!]?.act : undefined);
  const key = () => `${props.campaign.game}:${id()}`;
  const big = signal(false);
  const shown = () => list()[pickedOf(key(), list().length)];
  return (
    <Card title={t("leveling.map")} bodyClass="p-4 gap-3" testID="leveling-map">
      <If when={shown()} else={<Text class="text-sm text-muted-foreground">{t("leveling.noMap")}</Text>}>
        {(m) => (
          <View class="gap-3">
            <If when={list().length > 1}>
              <View class="flex-row items-center gap-2">
                <Text class="text-xs text-muted-foreground">{t("leveling.layouts", { n: list().length })}</Text>
                <LayoutPicker area={key()} n={list().length} />
              </View>
            </If>
            <LayoutCanvas map={m()} class="w-full rounded-sm" onPress={() => big.set(true)} />
            <Text class="text-xs text-muted-foreground">{t("leveling.mapHint")}</Text>
            <Modal open={big()} onOpenChange={(o) => big.set(o)} title={t("leveling.map")} class="w-[880px]">
              <LayoutCanvas map={m()} class="w-full" />
            </Modal>
          </View>
        )}
      </If>
    </Card>
  );
}
