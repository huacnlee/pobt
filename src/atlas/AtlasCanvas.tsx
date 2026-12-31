// The Atlas passive tree on one canvas, drawn with the official site's art: group backgrounds, connections (gold
// between allocated nodes), each node's icon (lit when allocated) in its frame; drag to pan, wheel / pinch / buttons
// to zoom, hover for the node's tooltip, click to allocate or free. As the passive tree's view (editor/pages/tree),
// panning and zooming move animated values the drawing reads, so the tree is recorded again only when the
// allocation changes; the hover path, what a click would free and search marks are a second, light canvas on top.
import { type AnimatedNode, Canvas, type CanvasRenderingContext2D, createAnimatedValue, signal, Text, token, View } from "nsh";
import { later } from "../ui/later";
import { Peek, ZoomControls } from "../ui";
import { wheelAction } from "../editor/pages/tree/wheel";
import { trAtlas } from "../editor/i18n";
import { t } from "./i18n";
import { type Edge, nodeAt, type RawNode, reach, statsOf, type Tree } from "./core/tree";

export type AtlasCanvasProps = {
  tree: Tree;
  alloc: Set<number>;
  choices: Record<number, number>;
  /** The nodes a click on the hovered node would allocate. */
  path: number[];
  /** The nodes a click on the hovered node would free. */
  freed: number[];
  matches: Set<number>;
  hovered: number | null;
  onHover: (id: number | null) => void;
  onPick: (id: number) => void;
  /** A node to bring into view, `seq` new each time. */
  focus?: { id: number; seq: number };
};

const TAU = Math.PI * 2;

/** The frame sprites of a kind: unallocated, allocated, on a path a click would take. */
const FRAMES: Partial<Record<RawNode["kind"], [string, string, string]>> = {
  normal: ["PSSkillFrame", "PSSkillFrameActive", "PSSkillFrameHighlighted"],
  notable: ["NotableFrameUnallocated", "NotableFrameAllocated", "NotableFrameCanAllocate"],
  keystone: ["KeystoneFrameUnallocated", "KeystoneFrameAllocated", "KeystoneFrameCanAllocate"],
  wormhole: ["WormholeFrameUnallocated", "WormholeFrameAllocated", "WormholeFrameCanAllocate"],
};

export function AtlasCanvas(props: AtlasCanvasProps) {
  const panX = createAnimatedValue(0);
  const panY = createAnimatedValue(0);
  const scale = createAnimatedValue(0.05);
  const inv: AnimatedNode = createAnimatedValue(1).div(scale);
  /** A width of `screen` points plus `world` tree units. */
  const width = (screen: number, world = 0) => inv.mul(screen).add(world);
  let view = { x: 0, y: 0, s: 0.05 };
  let size = { width: 0, height: 0 };
  /** The size the whole tree was last fitted to: until the view is moved, a new size fits it again. */
  let fitted = "";
  let moved = false;
  let focused = 0;
  let dragging = false;
  /** While the view is dragged: the closed hand shows (the open one over the map, the pointing one over a node). */
  const grabbing = signal(false);
  const viewTick = signal(0);
  const canvasHeight = signal(0);
  let ticks = 0;

  const fitScale = (of = size) => {
    const [x0, y0, x1, y1] = props.tree.raw.bounds;
    return Math.min(of.width / (x1 - x0 + 600), of.height / (y1 - y0 + 600));
  };
  const limits = () => ({ min: fitScale() * 0.8, max: 0.9 });

  const setView = (x: number, y: number, s: number) => {
    view = { x, y, s };
    panX.set(x);
    panY.set(y);
    scale.set(s);
    viewTick.set(++ticks);
  };

  /** The size the view was last placed for (a hidden page's nothing is not one). */
  let placed = { width: 0, height: 0 };
  /** The canvas has another size: what was in its middle stays there, and the picture grows and
   * shrinks with it, so as much of the tree shows. */
  const resized = (to: { width: number; height: number }) => {
    size = to;
    if (!to.width || !to.height || (to.width === placed.width && to.height === placed.height)) return;
    const was = placed;
    placed = to;
    if (!was.width || !moved) return;
    const k = fitScale(to) / fitScale(was);
    setView(to.width / 2 - (was.width / 2 - view.x) * k, to.height / 2 - (was.height / 2 - view.y) * k, view.s * k);
  };

  const fit = () => {
    if (!size.width || !size.height) return;
    const [x0, y0, x1, y1] = props.tree.raw.bounds;
    const s = fitScale();
    setView(size.width / 2 - ((x0 + x1) / 2) * s, size.height / 2 - ((y0 + y1) / 2) * s, s);
    fitted = `${size.width}x${size.height}`;
    moved = false;
  };

  const zoomAbout = (px: number, py: number, factor: number) => {
    moved = true;
    const { min, max } = limits();
    const s = Math.min(max, Math.max(min, view.s * factor));
    const k = s / view.s;
    setView(px - (px - view.x) * k, py - (py - view.y) * k, s);
  };
  const zoomButtons = (how: "in" | "out") => zoomAbout(size.width / 2, size.height / 2, how === "in" ? 1.4 : 1 / 1.4);

  const centre = (id: number) => {
    const n = props.tree.byId.get(id);
    if (!n || !size.width) return;
    moved = true;
    const s = Math.max(view.s, 0.25);
    setView(size.width / 2 - n.x * s, size.height / 2 - n.y * s, s);
  };

  const toTree = (p: { x: number; y: number }) => ({ x: (p.x - view.x) / view.s, y: (p.y - view.y) / view.s });

  const hover = (p: { x: number; y: number }) => {
    if (dragging) return;
    const t = toTree(p);
    const id = nodeAt(props.tree, t.x, t.y, 8 / view.s)?.id ?? null;
    if (id !== props.hovered) props.onHover(id);
  };

  const onKey = (key: string) => {
    const step = 80;
    if (key === "ArrowLeft") setView(view.x + step, view.y, view.s);
    else if (key === "ArrowRight") setView(view.x - step, view.y, view.s);
    else if (key === "ArrowUp") setView(view.x, view.y + step, view.s);
    else if (key === "ArrowDown") setView(view.x, view.y - step, view.s);
    else if (key === "+" || key === "=") zoomButtons("in");
    else if (key === "-") zoomButtons("out");
    else if (key === "0") fit();
  };

  // the art: a sprite of the official site's sheets, centred on (x, y), in tree units (its pixels / the sheets' zoom)
  const art = props.tree.raw.art;
  const zoom = props.tree.raw.zoom;
  const sprite = (cx: CanvasRenderingContext2D, name: string | undefined, x: number, y: number, sheet?: number, half = false) => {
    const sp = name ? art.sprites[name] : undefined;
    if (!sp) return false;
    const [s, sx, sy, sw, sh] = sp;
    const url = art.sheets[sheet ?? s];
    if (!url) return false;
    const w = sw / zoom;
    const h = sh / zoom;
    if (half) {
      // the top half as given, the bottom mirrored
      cx.drawImage(url, sx, sy, sw, sh, x - w / 2, y - h, w, h);
      cx.save();
      cx.translate(x, y);
      cx.scale(1, -1);
      cx.drawImage(url, sx, sy, sw, sh, -w / 2, -h, w, h);
      cx.restore();
    } else cx.drawImage(url, sx, sy, sw, sh, x - w / 2, y - h / 2, w, h);
    return true;
  };

  const edgePath = (cx: CanvasRenderingContext2D, e: Edge) => {
    const a = props.tree.byId.get(e.a)!;
    const b = props.tree.byId.get(e.b)!;
    if (e.arc) {
      cx.moveTo(a.x, a.y);
      cx.arc(e.cx, e.cy, e.r, e.a0, e.a1, e.ccw);
    } else {
      cx.moveTo(a.x, a.y);
      cx.lineTo(b.x, b.y);
    }
  };

  const circles = (cx: CanvasRenderingContext2D, nodes: RawNode[], k: number, grow = 0) => {
    cx.beginPath();
    for (const n of nodes) {
      const r = reach(n.kind) * k + grow;
      cx.moveTo(n.x + r, n.y);
      cx.arc(n.x, n.y, r, 0, TAU);
    }
  };

  /** Draws a node: a plain disc (all there is until the art loads, or offline), its icon and its frame. */
  const drawNode = (cx: CanvasRenderingContext2D, n: RawNode, state: 0 | 1 | 2) => {
    const frames = FRAMES[n.kind];
    if (!frames) return;
    const icon = n.kind === "wormhole" ? "on:Wormhole" : n.icon ? `on:${n.icon}` : undefined;
    sprite(cx, icon, n.x, n.y, state === 1 ? art.active : art.inactive);
    sprite(cx, frames[state], n.x, n.y);
  };

  const drawTree = (cx: CanvasRenderingContext2D) => {
    const tree = props.tree;
    const alloc = props.alloc;
    cx.save();
    cx.translate(panX, panY);
    cx.scale(scale, scale);
    cx.lineCap = "round";

    for (const [x, y, name, half] of tree.raw.groups) sprite(cx, name, x, y, undefined, half === 1);
    const start = tree.byId.get(tree.raw.start);
    if (start) sprite(cx, "AtlasPassiveSkillScreenStart", start.x, start.y);

    // connections: unallocated faint, allocated gold over them
    const on: Edge[] = [];
    const off: Edge[] = [];
    const lit = (id: number) => alloc.has(id) || id === tree.raw.start;
    for (const e of tree.edges) if (!e.hidden) (lit(e.a) && lit(e.b) ? on : off).push(e);
    for (const [list, colour, w, alpha] of [
      [off, token("muted-foreground"), width(1, 9), 0.45],
      [on, token("primary"), width(1.5, 14), 1],
    ] as const) {
      if (!list.length) continue;
      cx.beginPath();
      for (const e of list) edgePath(cx, e);
      cx.globalAlpha = alpha;
      cx.strokeStyle = colour;
      cx.lineWidth = w;
      cx.stroke();
    }
    cx.globalAlpha = 1;

    // masteries: the group's big icon, faint
    cx.globalAlpha = 0.85;
    for (const n of tree.nodes) if (n.kind === "mastery" && n.icon) sprite(cx, `mastery:${n.icon}`, n.x, n.y);
    cx.globalAlpha = 1;

    // nodes: a disc under each (what shows without the art), then the art
    const nodes = tree.nodes.filter((n) => FRAMES[n.kind]);
    for (const litNow of [false, true]) {
      const list = nodes.filter((n) => alloc.has(n.id) === litNow);
      if (!list.length) continue;
      circles(cx, list, 0.62);
      cx.fillStyle = litNow ? token("primary") : token("card");
      cx.fill();
      cx.strokeStyle = litNow ? token("primary") : token("muted-foreground");
      cx.lineWidth = width(1, 4);
      cx.stroke();
    }
    for (const n of nodes) drawNode(cx, n, alloc.has(n.id) ? 1 : 0);
    cx.restore();
  };

  const drawMarks = (cx: CanvasRenderingContext2D) => {
    const tree = props.tree;
    cx.translate(panX, panY);
    cx.scale(scale, scale);
    cx.lineCap = "round";
    const alloc = props.alloc;

    // the way a click would take: its connections and nodes highlighted
    if (props.path.length) {
      const path = new Set(props.path);
      const lit = (id: number) => alloc.has(id) || path.has(id) || id === tree.raw.start;
      cx.beginPath();
      for (const e of tree.edges) if (!e.hidden && (path.has(e.a) || path.has(e.b)) && lit(e.a) && lit(e.b)) edgePath(cx, e);
      cx.strokeStyle = token("primary");
      cx.globalAlpha = 0.6;
      cx.lineWidth = width(1.5, 12);
      cx.stroke();
      cx.globalAlpha = 1;
      for (const id of path) {
        const n = tree.byId.get(id);
        if (n) drawNode(cx, n, 2);
      }
    }

    // what a click would free, in red
    if (props.freed.length) {
      const freed = new Set(props.freed);
      cx.beginPath();
      for (const e of tree.edges) if (!e.hidden && freed.has(e.a) && (freed.has(e.b) || alloc.has(e.b))) edgePath(cx, e);
      cx.strokeStyle = token("destructive");
      cx.globalAlpha = 0.7;
      cx.lineWidth = width(2, 12);
      cx.stroke();
      circles(
        cx,
        props.freed.map((id) => tree.byId.get(id)).filter((n): n is RawNode => !!n),
        0.75,
        4,
      );
      cx.lineWidth = width(2, 8);
      cx.stroke();
      cx.globalAlpha = 1;
    }

    const h = props.hovered !== null ? tree.byId.get(props.hovered) : undefined;
    if (h) {
      circles(cx, [h], 0.8, 6);
      cx.strokeStyle = token("foreground");
      cx.lineWidth = width(2, 4);
      cx.stroke();
    }

    if (props.matches.size) {
      cx.beginPath();
      for (const id of props.matches) {
        const n = tree.byId.get(id);
        if (!n) continue;
        const r = reach(n.kind) * 1.3 + 40;
        cx.moveTo(n.x + r, n.y);
        cx.arc(n.x, n.y, r, 0, TAU);
      }
      cx.strokeStyle = token("warning");
      cx.lineWidth = width(2.5, 10);
      cx.stroke();
    }
  };

  const hoveredNode = () => (props.hovered !== null ? props.tree.byId.get(props.hovered) : undefined);

  const anchorBox = (n: RawNode) => {
    viewTick();
    const r = Math.max(4, reach(n.kind) * 0.7 * view.s);
    return { left: n.x * view.s + view.x - r, top: n.y * view.s + view.y - r, width: r * 2, height: r * 2 };
  };

  const action = (n: RawNode) => {
    if (props.alloc.has(n.id)) return t("atlas.clickFree", { count: props.freed.length });
    if (props.path.length) return t("atlas.clickAllocate", { count: props.path.length });
    return n.kind === "mastery" || n.kind === "start" ? "" : t("atlas.unreachable");
  };

  return (
    <View class="relative flex-1 overflow-hidden bg-background">
      <Canvas
        accessibilityLabel={t("atlas.treeLabel")}
        accessibilityHint={t("atlas.treeHint")}
        focusable
        captureKeys={["left", "right", "up", "down"]}
        onKeyDown={(e) => onKey(e.key)}
        pan={{ x: panX, y: panY }}
        onPanStart={() => {
          dragging = true;
          grabbing.set(true);
          moved = true;
          props.onHover(null);
        }}
        onPanEnd={(e) => {
          dragging = false;
          grabbing.set(false);
          setView(e.value?.x ?? view.x, e.value?.y ?? view.y, view.s);
        }}
        onWheel={(e) => {
          zoomAbout(e.position.x, e.position.y, wheelAction(e).zoom);
          hover(e.position);
        }}
        onPinch={(e) => zoomAbout(e.position.x, e.position.y, 1 + e.delta)}
        onMouseMove={(e) => {
          if (e.pressedButton) return;
          hover(e.position);
        }}
        onMouseLeave={() => props.onHover(null)}
        onPress={(e) => {
          if (dragging) return;
          const p = toTree(e.position);
          const n = nodeAt(props.tree, p.x, p.y, 8 / view.s);
          if (n) props.onPick(n.id);
        }}
        onLayout={({ bounds }) => {
          resized({ width: bounds.size.width, height: bounds.size.height });
          canvasHeight.set(size.height);
        }}
        style={{ cursor: grabbing() ? "grabbing" : props.hovered !== null ? "pointer" : "grab" }}
        class="absolute inset-0 focus-visible:border-2 focus-visible:border-ring"
        draw={(cx, area) => {
          size = { width: area.width, height: area.height };
          if (size.width !== placed.width || size.height !== placed.height) later(() => resized(size));
          // the view fitted to a new size, a node chosen brought into view: after this drawing's run (the view's
          // ticks are signals, not written from inside it)
          if (!moved && fitted !== `${size.width}x${size.height}`) {
            fitted = `${size.width}x${size.height}`;
            later(fit);
          }
          const f = props.focus;
          if (f && f.seq !== focused) {
            focused = f.seq;
            later(() => centre(f.id));
          }
          drawTree(cx);
        }}
      />
      <Canvas class="absolute inset-0" style={{ pointerEvents: "none" }} accessibilityElementsHidden draw={(cx) => drawMarks(cx)} />

      <ZoomControls labels={{ zoomIn: t("atlas.zoomIn"), zoomOut: t("atlas.zoomOut"), fit: t("atlas.fit") }} onZoom={zoomButtons} onFit={fit} />

      <If when={hoveredNode()}>
        {(n) => (
          <View
            role="none"
            class="absolute"
            style={{ pointerEvents: "none", ...anchorBox(n()) }}
            tooltip={
              <Peek open placement="right" align="start" class="max-w-[440px] overflow-hidden">
                <NodeTip node={n()} allocated={props.alloc.has(n().id)} choice={props.choices[n().id]} action={action(n())} maxHeight={Math.max(240, canvasHeight())} />
              </Peek>
            }
          />
        )}
      </If>
    </View>
  );
}

const KIND_KEY = {
  normal: "atlas.kindNormal",
  notable: "atlas.kindNotable",
  keystone: "atlas.kindKeystone",
  mastery: "atlas.kindMastery",
  wormhole: "atlas.kindWormhole",
  start: "atlas.kindStart",
} as const;

/** A node's tooltip: its name and kind, its stats (a choice's options, the chosen one lit), its reminder and flavour
 * text, and what a click does; all in the language in use. */
function NodeTip(props: { node: RawNode; allocated: boolean; choice: number | undefined; action: string; maxHeight: number }) {
  const n = () => props.node;
  const chosen = () => statsOf(n(), props.choice);
  return (
    <View role="none" class="overflow-hidden" style={{ maxHeight: props.maxHeight }}>
      <View class="gap-0.5 border-b border-border px-3 py-2">
        <Text class={`text-sm font-semibold ${props.allocated ? "text-primary" : "text-foreground"}`}>{trAtlas(n().name) || t(KIND_KEY[n().kind])}</Text>
        <Text class="text-xs text-muted-foreground">
          {t(KIND_KEY[n().kind])}
          {props.allocated ? ` · ${t("atlas.allocated")}` : ""}
        </Text>
      </View>
      <View class="gap-1 px-3 py-2">
        <Each of={n().stats}>{(s) => <Text class="text-xs leading-snug text-foreground">{trAtlas(s())}</Text>}</Each>
        <Each of={n().variants ?? []}>
          {(v) => (
            <View class="flex-row gap-1.5">
              <Text class={`text-xs ${v().stats === chosen() && props.allocated ? "text-primary" : "text-muted-foreground"}`}>{v().stats === chosen() ? "◆" : "◇"}</Text>
              <Text class={`flex-1 text-xs leading-snug ${v().stats === chosen() && props.allocated ? "text-foreground" : "text-muted-foreground"}`}>
                {v().stats.map((s) => trAtlas(s)).join("\n")}
              </Text>
            </View>
          )}
        </Each>
        <Each of={n().reminder ?? []}>{(s) => <Text class="text-xs leading-snug text-muted-foreground">{trAtlas(s())}</Text>}</Each>
        <If when={n().flavour?.length}>
          <Text class="text-xs italic leading-snug text-warning">{(n().flavour ?? []).map((s) => trAtlas(s)).join("\n")}</Text>
        </If>
        <If when={n().variants?.length && props.allocated}>
          <Text class="text-xs text-muted-foreground">{t("atlas.chooseHint")}</Text>
        </If>
      </View>
      <If when={props.action}>
        <View class="border-t border-border px-3 py-1.5">
          <Text class="text-xs text-muted-foreground">{props.action}</Text>
        </View>
      </If>
    </View>
  );
}
