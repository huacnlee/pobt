// The guide to the area the player is in (poenavi's, translated), the player's own note on it, and the overlay: a small
// window over the game with the area, the experience, the run's time and the guide's short form (poenavi's みになび).
import { Canvas, type CanvasRenderingContext2D, computed, effect, type JSX, Path2D, signal, Text, untracked, View } from "nsh";
import { Window, type WindowRef } from "nsh/desktop";
import { Pob } from "pobt/native";
import { t } from "nsh/i18n";
import { Badge, Card, IconButton, Modal, Segmented, Slider, Switch } from "../ui";
import { tx } from "../market/data/i18n";
import { language } from "../editor/i18n";
import { type Campaign, type Lang, nameIn } from "./core/campaign";
import { ARROWS, type Guide, type GuideFile, guideFor, MARKS, pieces, plainText, ROUTES, textIn } from "./core/guide";
import { changeLevelingSettings, levelingSettings } from "./settings";
import { type LayoutMap, layouts, type Watched } from "./store";
import { labAreaName } from "./compass";
import { LabMap, LabWhere, labOf } from "./Lab";

const lang = (): Lang => (language() ?? "en") as Lang;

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
function OverlayContent(props: { here: () => Here | null; w: () => Watched | undefined; campaign: () => Campaign | undefined; onClose: () => void; onFold: (top: number) => void }) {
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
  return (
    <View class="flex-1 gap-1.5 p-2.5" desktop={{ windowDrag: true }}>
      {/* the backdrop alone fades: the text and the map stay as they are over the game */}
      <View class="absolute inset-0 rounded-(--radius) bg-background" style={{ opacity: levelingSettings().overlayOpacity }} />
      <View class="gap-1.5" onLayout={(e) => (top = e.bounds.size.height)}>
      <View class="flex-row items-center gap-2">
        <Text class="flex-1 truncate font-display text-sm text-primary">{area() ? nameIn(area()!.name, lang()) : ((props.here() && labAreaName(props.here()!.id, lang())) ?? t("leveling.noArea"))}</Text>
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
      <If when={lab.inside()}>
        <LabWhere run={lab.run()} here={lab.here()} place={lab.place()} />
      </If>
      </View>
      <If when={levelingSettings().overlayMap && props.here() && props.campaign()}>
        <If
          when={lab.inside()}
          else={<AreaMap game={props.campaign()!.game} id={props.here()!.id} fill />}
        >
          <If when={lab.compass()} else={<Text class="text-xs text-muted-foreground">{t("leveling.lab.noCompass")}</Text>}>
            {(c) => (
              <View class="min-h-32 flex-1">
                <LabMap compass={c()} place={lab.place()} onPick={lab.pick} fill class="h-full w-full rounded-sm" />
              </View>
            )}
          </If>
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

/** A mark of a map: what is there (a door, the waypoint, a boss, a point to go to, the start, an item to take). */
export type MarkKind = "exit" | "waypoint" | "boss" | "point" | "start" | "item";

/** The marks' colours, the same on every map and in the legend. */
const MARK_COLOURS: Record<MarkKind, string> = {
  exit: "#f08a3c",
  waypoint: "#60a5fa",
  boss: "#ef4444",
  point: "#facc15",
  start: "#4ade80",
  item: "#c084fc",
};

/** Draws mark `k` centred on (x, y), `r` its radius: the same shape on every map, on a dark ring to stand out of the
 * map's lines. */
function drawMark(cx: CanvasRenderingContext2D, k: MarkKind, x: number, y: number, r: number) {
  const colour = MARK_COLOURS[k];
  cx.save();
  cx.translate(x, y);
  cx.lineJoin = "round";
  cx.lineWidth = r * 0.28;
  cx.strokeStyle = "#0c0e16";
  cx.fillStyle = colour;
  const shape = () => {
    cx.beginPath();
    switch (k) {
      // a door: an arch
      case "exit":
        cx.moveTo(-r * 0.7, r);
        cx.lineTo(-r * 0.7, -r * 0.1);
        cx.arc(0, -r * 0.1, r * 0.7, Math.PI, 0);
        cx.lineTo(r * 0.7, r);
        cx.closePath();
        break;
      // the waypoint: a diamond
      case "waypoint":
        cx.moveTo(0, -r);
        cx.lineTo(r, 0);
        cx.lineTo(0, r);
        cx.lineTo(-r, 0);
        cx.closePath();
        break;
      // a point to go to: a star
      case "point":
        for (let i = 0; i < 10; i++) {
          const a = -Math.PI / 2 + (i * Math.PI) / 5;
          const d = i % 2 ? r * 0.45 : r;
          if (i) cx.lineTo(Math.cos(a) * d, Math.sin(a) * d);
          else cx.moveTo(Math.cos(a) * d, Math.sin(a) * d);
        }
        cx.closePath();
        break;
      // an item: a square on its side's half
      case "item":
        cx.rect(-r * 0.7, -r * 0.7, r * 1.4, r * 1.4);
        break;
      // the start, a boss: a disc
      default:
        cx.arc(0, 0, r * 0.8, 0, Math.PI * 2);
    }
  };
  shape();
  cx.stroke();
  cx.fill();
  // what sets them apart inside: the door's opening, the waypoint's eye, the boss's eyes
  cx.fillStyle = "#0c0e16";
  if (k === "exit") cx.fillRect(-r * 0.25, r * 0.05, r * 0.5, r * 0.95);
  if (k === "waypoint") {
    cx.beginPath();
    cx.arc(0, 0, r * 0.32, 0, Math.PI * 2);
    cx.fill();
  }
  if (k === "boss") {
    cx.beginPath();
    cx.arc(-r * 0.3, -r * 0.1, r * 0.17, 0, Math.PI * 2);
    cx.arc(r * 0.3, -r * 0.1, r * 0.17, 0, Math.PI * 2);
    cx.fill();
  }
  cx.restore();
}

/** Draws a layout fitted in `width` × `height`, centred: its lines in their colours, drawn a little thicker when the map
 * is small, then its marks, as large on the screen however small the map is. `bare`: no field, the overlay's
 * backdrop under it. */
function drawLayout(cx: CanvasRenderingContext2D, m: LayoutMap, width: number, height: number, bare = false) {
  const s = Math.min(width / m.w, height / m.h);
  cx.save();
  cx.translate((width - m.w * s) / 2, (height - m.h * s) / 2);
  cx.scale(s, s);
  if (!bare) {
    cx.fillStyle = "#0c0e16";
    cx.fillRect(0, 0, m.w, m.h);
  }
  cx.lineJoin = "round";
  pathsOf(m).forEach((p, i) => {
    cx.fillStyle = m.layers[i].c;
    cx.fill(p, "evenodd");
    if (s < 1) {
      cx.strokeStyle = m.layers[i].c;
      cx.lineWidth = (1 - s) / s;
      cx.stroke(p);
    }
  });
  const r = Math.max(5, Math.min(9, Math.min(width, height) / 40)) / s;
  for (const k of m.marks ?? []) drawMark(cx, k.k, k.x, k.y, r);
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

/** One of an area's layouts as Exile UI tells them apart by how their start looks: the whole layouts that start may
 * then be. */
export interface LayoutGroup {
  layouts: LayoutMap[];
}

/** The layouts of an area, by their start: "1", "2" … each a layout, or "1_1", "1_2" … the layouts of start 1. */
export function layoutsOf(game: "poe1" | "poe2", id: string | undefined): LayoutGroup[] {
  const file = layouts()?.[game];
  const groups = new Map<string, LayoutMap[]>();
  for (const n of (id && file?.areas[id]) || []) {
    const m = file!.maps[n];
    const start = m.name.split("_")[0];
    groups.set(start, [...(groups.get(start) ?? []), m]);
  }
  return [...groups.values()].map((layouts) => ({ layouts }));
}

/** The layout the player told is theirs, by area ("poe1:1_1_2"): its group, then the layout in it; the same on the
 * page and in the overlay. */
const pickedLayouts = signal<Record<string, [number, number]>>({});
const pickedOf = (key: string, groups: LayoutGroup[]): [number, number] => {
  const [g, l] = pickedLayouts()[key] ?? [0, 0];
  const gi = Math.min(g, Math.max(groups.length - 1, 0));
  return [gi, Math.min(l, Math.max((groups[gi]?.layouts.length ?? 1) - 1, 0))];
};
const pick = (key: string, g: number, l = 0) => pickedLayouts.set({ ...pickedLayouts(), [key]: [g, l] });

/** What an area's map shows: the layout picked. */
function shownOf(key: string, groups: LayoutGroup[]) {
  const [g, l] = pickedOf(key, groups);
  const group = groups[g];
  return group ? { layout: group.layouts[l], g, l } : null;
}

/** Small numbers to pick one of `n` by, on a see-through strip; `id` names each for the tests. */
function Numbers(props: { n: number; on: number; onPick: (i: number) => void; id: (i: number) => string; label: string }) {
  return (
    <View role="tablist" accessibilityLabel={props.label} class="flex-row rounded-sm bg-foreground/10">
      <Each of={Array.from({ length: props.n }, (_, i) => i)}>
        {(i) => {
          const on = () => props.on === i();
          return (
            <View
              role="tab"
              accessibilityState={{ selected: on() }}
              testID={props.id(i())}
              onPress={() => props.onPick(i())}
              class={`h-5 min-w-5 items-center justify-center rounded-sm px-1 ${on() ? "bg-primary/30" : "hover:bg-foreground/10"}`}
            >
              <Text class={`text-[11px] tabular-nums ${on() ? "font-medium text-primary" : "text-muted-foreground"}`}>{String(i() + 1)}</Text>
            </View>
          );
        }}
      </Each>
    </View>
  );
}

/** The buttons of an area's layouts: its starts, then the layouts of the start picked when it has several. */
function LayoutPicker(props: { area: string; groups: LayoutGroup[] }) {
  const at = () => pickedOf(props.area, props.groups);
  const under = () => props.groups[at()[0]]?.layouts.length ?? 0;
  return (
    <View class="flex-row flex-wrap items-center gap-1.5">
      <If when={props.groups.length > 1}>
        <Text class="text-[11px] text-muted-foreground">{t("leveling.layoutLabel")}</Text>
        <Numbers n={props.groups.length} on={at()[0]} onPick={(g) => pick(props.area, g)} id={(g) => `layout-${g + 1}`} label={t("leveling.layoutLabel")} />
      </If>
      <If when={under() > 1}>
        <Text class="text-[11px] text-muted-foreground">{t("leveling.thenLabel")}</Text>
        <Numbers n={under()} on={at()[1]} onPick={(l) => pick(props.area, at()[0], l)} id={(l) => `layout-${at()[0] + 1}-${l + 1}`} label={t("leveling.thenLabel")} />
      </If>
    </View>
  );
}

/** What the map shown has, said: its lines, its clues when it has some, each kind of mark it has, drawn as on it. */
function Legend(props: { map: LayoutMap }) {
  const kinds = () => [...new Set((props.map.marks ?? []).map((m) => m.k))];
  const line = (k: string) => props.map.layers.find((l) => l.k === k)?.c;
  return (
    <View class="flex-row flex-wrap items-center gap-3">
      <View class="flex-row items-center gap-1">
        <View class="h-0.5 w-3" style={{ backgroundColor: line("line") ?? "#d6dbef" }} />
        <Text class="text-[11px] text-muted-foreground">{t("leveling.legend.ground")}</Text>
      </View>
      <If when={line("clue")}>
        {(c) => (
          <View class="flex-row items-center gap-1">
            <View class="h-0.5 w-3" style={{ backgroundColor: c() }} />
            <Text class="text-[11px] text-muted-foreground">{t("leveling.legend.clue")}</Text>
          </View>
        )}
      </If>
      <Each of={kinds()}>
        {(k) => (
          <View class="flex-row items-center gap-1">
            <Canvas class="size-3.5" draw={(cx, area) => drawMark(cx, k(), area.width / 2, area.height / 2, Math.min(area.width, area.height) / 2 - 1)} />
            <Text class="text-[11px] text-muted-foreground">{t(`leveling.legend.${k()}`)}</Text>
          </View>
        )}
      </Each>
    </View>
  );
}

/** An area's map: the buttons of its layouts, the layout picked, the legend.
 * `fill`: as tall as the room it is given (the overlay's). */
export function AreaMap(props: { game: "poe1" | "poe2"; id: string; fill?: boolean; onPress?: () => void }) {
  const key = () => `${props.game}:${props.id}`;
  const groups = () => layoutsOf(props.game, props.id);
  const shown = () => shownOf(key(), groups());
  return (
    <If when={shown()} else={<Text class="text-xs text-muted-foreground">{t("leveling.noMap")}</Text>}>
      {(s) => (
        <View class={props.fill ? "flex-1 gap-1.5" : "gap-2"}>
          <LayoutPicker area={key()} groups={groups()} />
          <View class={props.fill ? "min-h-32 flex-1" : ""}>
            <LayoutCanvas map={s().layout} fill={props.fill} class={props.fill ? "h-full w-full rounded-sm" : "w-full rounded-sm"} onPress={props.onPress} />
          </View>
          <Legend map={s().layout} />
        </View>
      )}
    </If>
  );
}

/** The area's layouts: the ones it may have (the game picks one), each shown big when pressed. */
export function MapCard(props: { w: Watched; campaign: Campaign }) {
  const id = () => props.w.progress.area?.id;
  const big = signal(false);
  return (
    <Card title={t("leveling.map")} bodyClass="p-4 gap-3" testID="leveling-map">
      <If when={id()} else={<Text class="text-sm text-muted-foreground">{t("leveling.noMap")}</Text>}>
        {(a) => (
          <>
            <AreaMap game={props.campaign.game} id={a()} onPress={() => big.set(true)} />
            <Text class="text-xs text-muted-foreground">{t("leveling.mapHint")}</Text>
            <Modal open={big()} onOpenChange={(o) => big.set(o)} title={t("leveling.map")} class="w-[880px]">
              <AreaMap game={props.campaign.game} id={a()} />
            </Modal>
          </>
        )}
      </If>
    </Card>
  );
}
