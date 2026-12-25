// The passive tree drawn on one canvas from Path of Building's own layout: connections (lines and orbit arcs), nodes
// by kind, the allocated ones lit; drag to pan, wheel / two-finger swipe / pinch / buttons to zoom (as the classic tree), hover for POB's node tooltip, click to
// allocate or deallocate. Panning and zooming move animated values the drawing reads, so the tree is recorded again
// only when what it shows changes; hover, path and search marks are a second, light canvas on top.
import { type AnimatedNode, Canvas, type CanvasRenderingContext2D, createAnimatedValue, effect, OffscreenCanvas, cleanup, pixelRatio, resource, Scroll, signal, token, untracked, View } from "nsh";
import { GameTip, later, Separator, Peek, Text, ZoomControls } from "../../../ui";
import { ColoredText, plain } from "../../ColoredText";
import { TipLines } from "../../PobTip";
import { tr } from "../../i18n";
import { ART_SCALE, type Art, drawConnector, drawSized, drawSprite, drawTinted, loadTinted, type NodeSprites, spriteExtent } from "./art";
import { type Detail, detailOf, type ImageUse, imageUses, sameDetail } from "./detail";
import { type AscShift, type Edge, edgeKey, nodeAt, type NodeKind, type PlacedNode, type TreeModel } from "./model";
import { wheelAction } from "./wheel";
import { tt } from "./strings";
import { benchSeconds, DRAG_LAP, DRAG_RADIUS, MAX_LEVEL, runTreeBench, WHEEL_MS } from "./bench";
import { Pob } from "pobt/native";

/** A line of POB's node tooltip (PassiveTreeView:AddNodeTooltip). */
export type TipLine = { text?: string; size?: number; sep?: boolean };

/** A socketed jewel: its socket, its art (a POB asset name), its radius rings' art and sizes, and where they go. */
export type Jewel = [number, string, string, number, number, number, number];

export type TreeViewProps = {
  model: TreeModel | undefined;
  alloc: Set<number>;
  className: string;
  /** PassiveTreeView's saved view of the build (tree.lua `read`): zoomLevel, and the tree centre's offset in pixels. */
  view?: { level: number; x: number; y: number };
  /** POB's number of the build's class (its background art). */
  classId: number;
  /** POB's tree art; the tree is drawn plain until it has loaded. */
  art: Art | undefined;
  /** The ascendancies the build has (POB's ids): their nodes are drawn in full, the others faint. */
  ascendancies: string[];
  /** The nodes a click on the hovered node would allocate (PassiveTreeView's hover path). */
  hoverPath: number[];
  /** The build's socketed jewels (tree.lua `read`): `[id, overlay, ring, outer, inner, x, y]`. */
  jewels: Jewel[];
  /** PoE2: the build's ascendancy drawn in the class's portrait (the model has its nodes there already): its art
   * (connectors, group art), laid out by POB beside the tree, is drawn shifted as much. */
  ascShift?: AscShift;
  /** The nodes a click on the hovered node would deallocate. */
  hoverDepends: number[];
  matches: Set<number>;
  hovered: number | null;
  /** POB's tooltip of the hovered node, once read. */
  tip: TipLine[] | undefined;
  onHover: (id: number | null) => void;
  onPick: (id: number) => void;
  /** What the tooltip says a click does, for the hovered node. */
  action: string;
  /** Node power and trees compared (power.lua): the colour PassiveTreeView tints each node's art with. */
  tint?: Map<number, string>;
  /** The nodes drawn allocated besides `alloc`: all of them with the heat map on (`"all"`, as POB shows it), else
   * those allocated only in the tree compared. */
  lit?: Set<number> | "all";
  /** PoE2's weapon set passives: each set's colour (`#rrggbb`) and the set of each allocated node that is a set's.
   * POB draws their frames and connectors in their set's colour; here a ring and the connectors over the art. */
  weaponSets?: { colours: string[]; of: Map<number, number> };
  /** Whether the page is shown (it stays made when it is not): hidden, it keeps only the smallest copies of its art. */
  shown?: boolean;
  /** A node to bring into view (a search result chosen from the list). */
  focus?: { id: number; seq: number };
  /** Tests: `onDraw` hears each recording of the tree and may return the context to record it on instead (a spy
   * around the one given); `setView` is handed the view's setter (pan x, y, scale). */
  probe?: {
    onDraw?: (cx: CanvasRenderingContext2D) => CanvasRenderingContext2D | void;
    setView?: (set: (x: number, y: number, s: number) => void) => void;
  };
};

const TAU = Math.PI * 2;

/** The nodes POB has art for, with their sprites, per tree and art: they change with neither the allocation nor the
 * view, so a recording does not look them up again. */
const nodeArt = new WeakMap<TreeModel, { data: Art["data"]; nodes: { n: PlacedNode; s: NodeSprites }[] }>();
function artNodes(m: TreeModel, art: Art): { n: PlacedNode; s: NodeSprites }[] {
  const kept = nodeArt.get(m);
  if (kept?.data === art.data) return kept.nodes;
  const nodes: { n: PlacedNode; s: NodeSprites }[] = [];
  for (const n of m.nodes) {
    const s = art.byNode.get(n.id);
    if (s) nodes.push({ n, s });
  }
  nodeArt.set(m, { data: art.data, nodes });
  return nodes;
}

/** Resolves once the images `urls` are decoded, in NSH's cache: a canvas drawing one then has it at once, where it shows
 * nothing of an image until it has loaded. */
async function decoded(urls: string[]): Promise<void> {
  if (!urls.length) return;
  try {
    const canvas = new OffscreenCanvas(1, 1);
    const cx = canvas.getContext("2d");
    for (const url of urls) cx.drawImage(url, 0, 0, 1, 1);
    await canvas.convertToBlob({ scale: 1 });
  } catch {
    // no offscreen canvas here (the tests' headless runs): the canvas loads them itself
  }
}

/** How long the view rests before the art is drawn again for it, in ms. */
const REST = 120;

/** The time, in POB's units (GetTime × 0.00003), the jewel rings are drawn at: about 35° apart, a pair. */
const RING_TIME = 0.25;

export function TreeView(props: TreeViewProps) {
  // the view: screen = pan + scale × tree; animated values the canvases read natively, and their copy here for hit tests
  const panX = createAnimatedValue(0);
  const panY = createAnimatedValue(0);
  const scale = createAnimatedValue(0.03);
  const inv: AnimatedNode = createAnimatedValue(1).div(scale);
  /** A width of `screen` points plus `world` tree units. */
  const width = (screen: number, world = 0) => inv.mul(screen).add(world);
  let view = { x: 0, y: 0, s: 0.03 };
  let size = { width: 0, height: 0 };
  let fitted: string | null = null;
  let focused = 0;
  let dragging = false;
  /** While the view is dragged: the closed hand shows (the open one over the map, the pointing one over a node). */
  const grabbing = signal(false);
  const pointer = signal<{ x: number; y: number }>({ x: 0, y: 0 });
  const canvasSize = signal({ width: 0, height: 0 });
  /** Changes with the view, for what follows it outside the canvases (the tooltip's anchor). */
  const viewTick = signal(0);
  let ticks = 0;

  // PassiveTreeView's zoom: min(width, height) / tree.size × 1.2 ^ zoomLevel, zoomLevel 0 to its highest (its Zoom
  // clamps there: PoE1's POB at 12, PoE2's at 20)
  const pobScale = (level: number) => {
    const m = props.model;
    return m && m.size > 0 ? (Math.min(size.width, size.height) / m.size) * 1.2 ** level : 0;
  };
  const limits = () => {
    if (!props.model || !size.width) return { min: 0.01, max: 0.6 };
    return { min: pobScale(0), max: pobScale(props.model.maxZoom) };
  };

  const setView = (x: number, y: number, s: number) => {
    view = { x, y, s };
    panX.set(x);
    panY.set(y);
    scale.set(s);
    viewTick.set(++ticks);
    rested();
  };

  // The copy of each image of the art the canvases draw (detail.ts): for the view it rests on, set once its images are
  // decoded, so the tree is drawn again only when the view needs others. Panning and zooming draw what there is.
  const detail = signal<{ data: Art["data"]; of: Detail } | undefined>(undefined);
  let uses: { data: Art["data"]; model: TreeModel; of: ImageUse[] } | undefined;
  /** The images the tree's drawing holds. */
  let drawn = new Set<number>();
  const wanted = (m: TreeModel, art: Art): Detail => {
    if (uses?.data !== art.data || uses.model !== m) {
      uses = { data: art.data, model: m, of: imageUses(art.data, m, art.data.artScale ?? ART_SCALE, props.ascShift) };
    }
    const at = props.shown === false || !size.width ? undefined : { ...view, ...size, ratio: pixelRatio() };
    return detailOf(art.data, uses.of, at);
  };
  /** `art` drawn with the copies chosen for it; before any are, the view's as it is. */
  const detailed = (m: TreeModel, art: Art): Art => {
    let kept = detail();
    if (kept?.data !== art.data) {
      // the first drawing's stays until another is chosen, whichever canvas draws meanwhile
      if (first?.data !== art.data) first = { data: art.data, of: untracked(() => wanted(m, art)) };
      kept = first;
    }
    return { ...art, detail: kept.of };
  };
  /** The copies the first drawing of an art was made with. */
  let first: { data: Art["data"]; of: Detail } | undefined;
  let choosing = 0;
  const choose = async () => {
    const m = props.model;
    const art = props.art;
    if (!m || !art) return;
    const now = [detail(), first].find((d) => d?.data === art.data);
    const of = wanted(m, art);
    // a choice still loading is of a view since left
    const turn = ++choosing;
    if (now && sameDetail(now.of, of)) return;
    const more = of.flatMap((times, i) => {
      if (!drawn.has(i) || times === now?.of[i]) return [];
      return [times ? art.data.images[i]!.smaller![times - 1]! : art.urls[i]!];
    });
    await decoded(more);
    if (turn === choosing) detail.set({ data: art.data, of });
  };
  let resting: ReturnType<typeof setTimeout> | undefined;
  const rested = () => {
    clearTimeout(resting);
    resting = setTimeout(() => void untracked(choose), REST);
  };
  cleanup(() => {
    clearTimeout(resting);
    choosing++;
  });
  effect(() => {
    // another tree, size or screen, or the page shown or hidden
    void [props.model, props.art, props.shown, canvasSize(), pixelRatio()];
    rested();
  });

  props.probe?.setView?.(setView);

  /** Drawn in its allocated art: allocated, or lit by the heat map or the tree compared. */
  const shownOn = (n: PlacedNode) => {
    const lit = props.lit;
    return props.alloc.has(n.id) || (lit === "all" ? n.kind !== "classStart" && n.kind !== "ascStart" : !!lit?.has(n.id));
  };
  // POB's SetDrawColor before a node's base art: the tinted nodes' base art multiplied by their colours, made by the
  // host (drawn plain until it is made)
  const tinted = resource(
    () => {
      const m = props.model;
      const art = props.art;
      const tint = props.tint;
      if (!m || !art || !tint?.size) return undefined;
      const wants = new Set<string>();
      for (const { n, s } of artNodes(m, art)) {
        const c = tint.get(n.id);
        if (c) wants.add(`${shownOn(n) ? s.baseOn : s.baseOff} ${c}`);
      }
      // another tree's art numbers its sprites anew
      return `${art.data.key}|${[...wants].sort().join(",")}`;
    },
    (key) =>
      loadTinted(
        props.art!,
        key.slice(key.lastIndexOf("|") + 1).split(",").map((w) => {
          const [s, c] = w.split(" ");
          return [Number(s), c!] as [number, string];
        }),
      ),
  );

  const fit = () => {
    const m = props.model;
    if (!m || !size.width || !size.height) return;
    const b = m.bounds;
    const s = Math.min(size.width / (b.x1 - b.x0), size.height / (b.y1 - b.y0));
    setView(size.width / 2 - ((b.x0 + b.x1) / 2) * s, size.height / 2 - ((b.y0 + b.y1) / 2) * s, s);
    fitted = m.key.split(":")[0]!;
  };

  /** The view POB opens the build with: its saved zoomLevel and offset (PassiveTreeView's zoomX / zoomY: where the
   * tree's centre is, in pixels from the view's centre); the whole tree without them. */
  const openView = () => {
    const m = props.model;
    if (!m || !size.width || !size.height) return;
    const v = props.view;
    const s = pobScale(v?.level ?? 3);
    if (!s) {
      fit();
      return;
    }
    setView(size.width / 2 + (v?.x ?? 0), size.height / 2 + (v?.y ?? 0), s);
    fitted = m.key.split(":")[0]!;
  };

  // PassiveTreeView zooms about the pointer
  const zoomAbout = (px: number, py: number, factor: number) => {
    const { min, max } = limits();
    // "fit" may show the tree smaller than POB's least zoom: zooming out from there stays where it is
    const s = Math.min(max, Math.max(Math.min(min, view.s), view.s * factor));
    const k = s / view.s;
    setView(px - (px - view.x) * k, py - (py - view.y) * k, s);
  };

  // POBT_BENCH=tree-new: once the tree is open, drag it round a circle, then zoom it between levels 0 and 12
  const benchOn = Pob.devEnv("POBT_BENCH") === "tree-new";
  let benching = false;
  const bench = () => {
    benching = true;
    // after a few seconds, once the art has loaded and the first frames' hitches are over
    setTimeout(runBench, 3000);
  };
  const runBench = () => {
    // the classic bench's workload: zoom level 0, from the middle of the view
    zoomAbout(size.width / 2, size.height / 2, pobScale(0) / view.s);
    const from = { ...view };
    const half = benchSeconds() / 2;
    let level = 0;
    let dir = 1;
    let notches = 0;
    runTreeBench(
      "tree-new",
      (t) => {
        if (t < half) {
          const a = (t / DRAG_LAP) * TAU;
          setView(from.x + DRAG_RADIUS * (Math.cos(a) - 1), from.y + DRAG_RADIUS * Math.sin(a), from.s);
          return;
        }
        if (notches === 0 && level === 0) zoomAbout(size.width / 2, size.height / 2, pobScale(0) / view.s);
        const due = Math.floor(((t - half) * 1000) / WHEEL_MS);
        for (; notches < due; notches++) {
          if (level + dir < 0 || level + dir > MAX_LEVEL) dir = -dir;
          level += dir;
          zoomAbout(size.width / 2, size.height / 2, dir > 0 ? 1.2 : 1 / 1.2);
        }
      },
      () => {},
    );
  };

  const zoomButtons = (how: "in" | "out") => zoomAbout(size.width / 2, size.height / 2, how === "in" ? 1.4 : 1 / 1.4);

  /** Centres node `id`, zoomed in enough to read it. */
  const centre = (id: number) => {
    const n = props.model?.byId.get(id);
    if (!n || !size.width) return;
    const s = Math.max(view.s, 0.12);
    setView(size.width / 2 - n.x * s, size.height / 2 - n.y * s, s);
    pointer.set({ x: size.width / 2, y: size.height / 2 });
  };

  const toTree = (p: { x: number; y: number }) => ({ x: (p.x - view.x) / view.s, y: (p.y - view.y) / view.s });

  const hover = (p: { x: number; y: number }) => {
    const m = props.model;
    if (!m || dragging) return;
    const t = toTree(p);
    const id = nodeAt(m, t.x, t.y)?.id ?? null;
    if (id !== props.hovered) props.onHover(id);
    if (id !== null) pointer.set(p);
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

  const edgePath = (cx: CanvasRenderingContext2D, e: Edge) => {
    if (e.arc) {
      cx.moveTo(e.cx + e.r * Math.cos(e.a0), e.cy + e.r * Math.sin(e.a0));
      cx.arc(e.cx, e.cy, e.r, e.a0, e.a0 + e.sweep);
    } else {
      cx.moveTo(e.x1, e.y1);
      cx.lineTo(e.x2, e.y2);
    }
  };

  const circles = (cx: CanvasRenderingContext2D, nodes: PlacedNode[], grow = 0) => {
    cx.beginPath();
    for (const n of nodes) {
      const r = n.r + grow;
      cx.moveTo(n.x + r, n.y);
      cx.arc(n.x, n.y, r, 0, TAU);
    }
  };

  // what the tree shows, in PassiveTreeView:Draw's order with POB's own art: the background, the class's art, group
  // backgrounds; masteries and effects (layer 15); connectors (layer 20); the other nodes, socketed jewels and jewel
  // radius rings (layer 25). The whole tree is recorded, and only again when the allocation, the art, the jewels or
  // the class changes: the drawing reads no view, so panning and zooming only move the animated values its
  // `save → translate(pan) → scale(zoom) → … → restore` reads, and NSH moves its tiles (line widths follow the zoom
  // through `inv`, shown once the zoom rests).
  /** Draws `draw` shifted where the build's ascendancy is shown, when `asc` is it. */
  const atAsc = (cx: CanvasRenderingContext2D, asc: string | undefined, draw: () => void) => {
    const sh = props.ascShift;
    if (!sh || !asc || asc !== sh.id) {
      draw();
      return;
    }
    cx.save();
    cx.translate(sh.dx, sh.dy);
    draw();
    cx.restore();
  };

  const drawTree = (cx: CanvasRenderingContext2D) => {
    const m = props.model;
    if (!m) return;
    cx.save();
    cx.translate(panX, panY);
    cx.scale(scale, scale);
    cx.lineCap = "round";
    const art = props.art;
    if (art) {
      drawn = new Set();
      drawArt(cx, m, { ...detailed(m, art), drawn });
    } else drawPlain(cx, m);
    drawWeaponSets(cx, m);
    cx.restore();
  };

  const drawArt = (cx: CanvasRenderingContext2D, m: TreeModel, art: Art) => {
    const alloc = props.alloc;
    const tint = props.tint;
    const tints = tint?.size ? tinted() : undefined;
    // a node's base art, in its colour where POB tints it
    const base = (n: PlacedNode, sprite: number) => {
      const c = tint?.get(n.id);
      if (!c || !drawTinted(cx, art, tints, sprite, c, n.x, n.y)) drawSprite(cx, art, sprite, n.x, n.y);
    };
    const own = new Set(props.ascendancies);

    // the background, tiled from the tree's origin (bg.width × 1.33 × 2.5 a tile), over the tree only
    const bg = art.data.sprites[art.data.background - 1];
    if (bg) {
      const tile = bg[5] * (art.data.artScale ?? ART_SCALE) * 2.5;
      const b = m.bounds;
      for (let tx = Math.floor(b.x0 / tile) * tile; tx < b.x1; tx += tile) {
        for (let ty = Math.floor(b.y0 / tile) * tile; ty < b.y1; ty += tile) {
          drawSized(cx, art, art.data.background, tx + tile / 2, ty + tile / 2, tile, tile);
        }
      }
    }
    // PoE2: an ascendancy's background in place of its class's ("*"), and the lit ring turned
    const mine = art.data.classArt.filter((a) => a[0] === props.classId);
    const ascShown = mine.some((a) => a[4] && a[4] !== "*" && own.has(a[4]));
    for (const [, s, x, y, who, angle] of mine) {
      if (who === "*" ? ascShown : who && !own.has(who)) continue;
      if (angle) {
        cx.save();
        cx.translate(x, y);
        cx.rotate(angle);
        drawSprite(cx, art, s, 0, 0);
        cx.restore();
      } else drawSprite(cx, art, s, x, y);
    }
    // the alpha is set only where it changes: the whole tree is thousands of operations, recorded at once
    let alpha = 1;
    const setAlpha = (a: number) => {
      if (a !== alpha) cx.globalAlpha = alpha = a;
    };
    for (const g of art.data.groups) {
      if (!spriteExtent(art, g[2])) continue;
      const asc = art.groupAsc(g);
      setAlpha(asc && !own.has(asc) ? 0.5 : 1);
      atAsc(cx, asc, () => drawSprite(cx, art, g[2], g[0], g[1], g[3] === 1));
    }
    setAlpha(1);

    const nodes = artNodes(m, art);

    // layer 15: masteries, and effect art
    for (const { n, s } of nodes) {
      const on = shownOn(n);
      if (s.effect > 0 || (s.effect < 0 && on)) drawSprite(cx, art, Math.abs(s.effect), n.x, n.y);
      if (s.under) base(n, on ? s.baseOn : s.baseOff);
    }

    // layer 20: connectors, Active between allocated nodes; other ascendancies' greyed (POB tints them 0.75)
    for (const k of art.data.connectors) {
      const a = m.byId.get(k[0]!);
      const b = m.byId.get(k[1]!);
      if (!a || !b) continue;
      const foreign = !!a.ascendancy && !own.has(a.ascendancy);
      setAlpha(foreign ? 0.75 : 1);
      atAsc(cx, a.ascendancy, () => drawConnector(cx, art, k, alloc.has(k[0]!) && alloc.has(k[1]!) ? 2 : 0));
    }
    setAlpha(1);

    // layer 25: the other nodes (icon, then frame), a socket's frame and its jewel
    const jewels = jewelsById();
    for (const { n, s } of nodes) {
      if (s.under) continue;
      const on = shownOn(n);
      base(n, on ? s.baseOn : s.baseOff);
      drawSprite(cx, art, on ? s.frameOn : s.frameOff, n.x, n.y);
      const j = jewels.get(n.id);
      if (j && j[1]) {
        const overlay = art.data.named[j[1]];
        if (overlay) drawSprite(cx, art, overlay, n.x, n.y);
      }
    }

    // jewel radius rings (drawJewelRadius), tinted 0.7, drawn still where POB turns them slowly
    cx.globalAlpha = 0.7;
    for (const j of props.jewels) {
      const [, , ring, outer, inner, x, y] = j;
      if (!ring) continue;
      const named = art.data.named;
      // POB turns each ring art by `speed × time` (DrawImageRotated), the two of a pair opposite ways; drawn still, at
      // a fixed time, so they lie apart as POB's usually do rather than on top of each other
      const turned = (name: string, size: number, speed: number) => {
        const sprite = named[name];
        if (!sprite || !size) return;
        cx.save();
        cx.translate(x, y);
        cx.rotate(speed * RING_TIME);
        drawSized(cx, art, sprite, 0, 0, size * 2, size * 2);
        cx.restore();
      };
      if (ring === "impossible") {
        turned("jewelShadedOuterRing", outer, -0.8);
        turned("jewelShadedOuterRingFlipped", outer, 1);
        turned("jewelShadedInnerRing", inner, -1.2);
        turned("jewelShadedInnerRingFlipped", inner, 1);
      } else if (ring === "shaded") {
        turned("jewelShadedOuterRing", outer, -0.7);
        turned("jewelShadedOuterRingFlipped", outer, 0.7);
        turned("jewelShadedInnerRing", inner, -0.7);
        turned("jewelShadedInnerRingFlipped", inner, 0.7);
      } else {
        turned(`${ring}1`, outer, -0.7);
        turned(`${ring}2`, outer, 0.7);
      }
    }
    cx.globalAlpha = 1;
  };

  const jewelsById = () => new Map(props.jewels.map((j) => [j[0], j] as const));

  // PoE2's weapon set passives over the tree, in their set's colour (PassiveTreeView's WEAPONSET<n>): the connectors
  // between allocated nodes one of which is a set's, then a faint halo and a ring round each of the set's nodes, all
  // translucent
  const drawWeaponSets = (cx: CanvasRenderingContext2D, m: TreeModel) => {
    const w = props.weaponSets;
    if (!w?.of.size) return;
    const alloc = props.alloc;
    w.colours.forEach((colour, i) => {
      const set = i + 1;
      const edges = m.edges.filter((e) => alloc.has(e.a) && alloc.has(e.b) && (w.of.get(e.a) === set || w.of.get(e.b) === set));
      const nodes = [...w.of].filter(([, s]) => s === set).map(([id]) => m.byId.get(id)).filter((n): n is PlacedNode => !!n);
      if (!edges.length && !nodes.length) return;
      cx.strokeStyle = colour;
      // the set's path, thick enough to follow zoomed out, translucent so the connectors' art shows through
      if (edges.length) {
        cx.globalAlpha = 0.55;
        cx.beginPath();
        for (const e of edges) edgePath(cx, e);
        cx.lineWidth = width(1.5, 9);
        cx.stroke();
      }
      if (nodes.length) {
        // a faint halo round each of the set's nodes (a band outside the frame: the node's art stays clear), then a
        // translucent ring on its frame
        cx.globalAlpha = 0.18;
        circles(cx, nodes, 16);
        cx.lineWidth = width(0, 14);
        cx.stroke();
        cx.globalAlpha = 0.7;
        circles(cx, nodes, 6);
        cx.lineWidth = width(1.25, 6);
        cx.stroke();
      }
      cx.globalAlpha = 1;
    });
  };

  // without POB's art (until it has loaded): lines, arcs and circles
  const drawPlain = (cx: CanvasRenderingContext2D, m: TreeModel) => {
    const alloc = props.alloc;
    const on: Edge[] = [];
    const off: Edge[] = [];
    for (const e of m.edges) (alloc.has(e.a) && alloc.has(e.b) ? on : off).push(e);
    for (const [list, colour, w] of [
      [off, token("muted-foreground"), width(1.5, 8)],
      [on, token("primary"), width(2, 14)],
    ] as const) {
      if (!list.length) continue;
      cx.beginPath();
      for (const e of list) edgePath(cx, e);
      cx.strokeStyle = colour;
      cx.lineWidth = w;
      cx.stroke();
    }
    const nodes = m.nodes.filter((n) => n.kind !== "classStart" && n.kind !== "ascStart");
    for (const lit of [false, true]) {
      const list = nodes.filter((n) => alloc.has(n.id) === lit);
      if (!list.length) continue;
      circles(cx, list);
      cx.fillStyle = lit ? token("primary") : token("card");
      cx.fill();
      cx.strokeStyle = lit ? token("primary") : token("muted-foreground");
      cx.lineWidth = width(1, 4);
      cx.stroke();
    }
    // node power and trees compared: POB's colours filled in
    const tint = props.tint;
    if (tint?.size) {
      for (const n of nodes) {
        const c = tint.get(n.id);
        if (!c) continue;
        circles(cx, [n], -2);
        cx.fillStyle = c;
        cx.fill();
      }
    }
  };

  // what moves under the pointer, as POB shows it: the path a click would take (Intermediate connectors, the nodes in
  // their "can allocate" art), the hovered node drawn as allocated, the nodes a click would free in red, a hovered
  // socket's radii; search matches ringed
  const drawMarks = (cx: CanvasRenderingContext2D) => {
    const m = props.model;
    if (!m) return;
    const art = props.art && detailed(m, props.art);
    const matches = props.matches;
    const hovered = props.hovered;
    const alloc = props.alloc;
    cx.translate(panX, panY);
    cx.scale(scale, scale);
    cx.lineCap = "round";

    const path = new Set(props.hoverPath);
    if (path.size && hovered !== null) {
      // getState: Intermediate where both ends are allocated, hovered or on the path (and not both allocated)
      const lit = (id: number) => alloc.has(id) || id === hovered || path.has(id);
      const plainEdges: Edge[] = [];
      for (const id of [...path, hovered]) {
        const n = m.byId.get(id);
        if (!n) continue;
        for (const e of m.edges) {
          if (e.a !== id && e.b !== id) continue;
          if (!lit(e.a) || !lit(e.b) || (alloc.has(e.a) && alloc.has(e.b))) continue;
          const list = art?.byPair.get(edgeKey(e.a, e.b));
          if (art && list?.length) for (const k of list) atAsc(cx, n.ascendancy, () => drawConnector(cx, art, k, 1));
          else plainEdges.push(e);
        }
      }
      if (plainEdges.length) {
        cx.beginPath();
        for (const e of plainEdges) edgePath(cx, e);
        cx.strokeStyle = token("primary");
        cx.lineWidth = width(2, 14);
        cx.stroke();
      }
      const plainNodes: PlacedNode[] = [];
      for (const id of path) {
        const n = m.byId.get(id);
        const s = art?.byNode.get(id);
        if (!n || id === hovered || alloc.has(id)) continue;
        if (!art || !s) {
          plainNodes.push(n);
          continue;
        }
        drawSprite(cx, art, s.basePath, n.x, n.y);
        drawSprite(cx, art, s.framePath, n.x, n.y);
      }
      if (plainNodes.length) {
        circles(cx, plainNodes, 6);
        cx.strokeStyle = token("primary");
        cx.lineWidth = width(1.5, 6);
        cx.stroke();
      }
    }

    // the nodes a click would free: POB turns them and their connectors red
    if (props.hoverDepends.length) {
      const set = new Set(props.hoverDepends);
      cx.beginPath();
      for (const e of m.edges) if (set.has(e.a) && set.has(e.b)) edgePath(cx, e);
      cx.strokeStyle = token("destructive");
      cx.globalAlpha = 0.7;
      cx.lineWidth = width(2, 12);
      cx.stroke();
      circles(
        cx,
        props.hoverDepends.map((id) => m.byId.get(id)).filter((n): n is PlacedNode => !!n),
        4,
      );
      cx.lineWidth = width(1.5, 8);
      cx.stroke();
      cx.globalAlpha = 1;
    }

    const h = hovered !== null ? m.byId.get(hovered) : undefined;
    if (h) {
      const s = art?.byNode.get(h.id);
      if (art && s && h.kind !== "classStart" && h.kind !== "ascStart") {
        const on = alloc.has(h.id);
        drawSprite(cx, art, on ? s.baseOn : s.baseHover, h.x, h.y);
        drawSprite(cx, art, s.frameOn, h.x, h.y);
        const j = jewelsById().get(h.id);
        const overlay = j && j[1] ? art.data.named[j[1]] : 0;
        if (overlay) drawSprite(cx, art, overlay, h.x, h.y);
      } else if (!art || !s) {
        circles(cx, [h], 14);
        cx.strokeStyle = token("foreground");
        cx.lineWidth = width(2, 4);
        cx.stroke();
      }
      // a hovered socket shows the jewel radii, in POB's colours (data, not the app's)
      if (h.kind === "jewel" && art) {
        for (const [outer, inner, colour] of art.data.radii) {
          if (inner !== 0) continue;
          cx.beginPath();
          cx.arc(h.x, h.y, outer, 0, TAU);
          cx.strokeStyle = colour.replace(/^\^x/, "#");
          cx.lineWidth = width(1.5, 6);
          cx.stroke();
        }
      }
    }

    if (matches.size) {
      // a ring that stays visible zoomed out
      cx.beginPath();
      for (const id of matches) {
        const n = m.byId.get(id);
        if (!n) continue;
        const r = n.r * 1.6 + 30;
        cx.moveTo(n.x + r, n.y);
        cx.arc(n.x, n.y, r, 0, TAU);
      }
      cx.strokeStyle = token("warning");
      cx.lineWidth = width(2.5, 10);
      cx.stroke();
    }
  };

  const hoveredNode = () => (props.hovered !== null ? props.model?.byId.get(props.hovered) : undefined);

  /** The hovered node's box on screen (POB's `node.size` across), following the view. */
  const anchorBox = (n: PlacedNode) => {
    viewTick();
    const r = Math.max(4, n.r * view.s);
    return { left: n.x * view.s + view.x - r, top: n.y * view.s + view.y - r, width: r * 2, height: r * 2 };
  };

  return (
    <View class="relative flex-1 overflow-hidden bg-background">
      <Canvas
        accessibilityLabel={tt("treeLabel")}
        accessibilityHint={tt("treeHint")}
        focusable
        captureKeys={["left", "right", "up", "down"]}
        onKeyDown={(e) => onKey(e.key)}
        pan={{ x: panX, y: panY }}
        onPanStart={() => {
          dragging = true;
          grabbing.set(true);
          props.onHover(null);
        }}
        onPanEnd={(e) => {
          dragging = false;
          grabbing.set(false);
          setView(e.value?.x ?? view.x, e.value?.y ?? view.y, view.s);
        }}
        onWheel={(e) => {
          const a = wheelAction(e);
          zoomAbout(e.position.x, e.position.y, a.zoom);
          hover(e.position);
        }}
        onPinch={(e) => zoomAbout(e.position.x, e.position.y, 1 + e.delta)}
        onMouseMove={(e) => {
          if (e.pressedButton) return;
          hover(e.position);
        }}
        onMouseLeave={() => props.onHover(null)}
        onPress={(e) => {
          const m = props.model;
          if (!m || dragging) return;
          const t = toTree(e.position);
          const n = nodeAt(m, t.x, t.y);
          if (n) props.onPick(n.id);
        }}
        onLayout={({ bounds }) => {
          size = { width: bounds.size.width, height: bounds.size.height };
          canvasSize.set(size);
        }}
        style={{ cursor: grabbing() ? "grabbing" : props.hovered !== null ? "pointer" : "grab" }}
        class="absolute inset-0 focus-visible:border-2 focus-visible:border-ring"
        draw={(cx, area) => {
          size = { width: area.width, height: area.height };
          // a newly loaded tree (not a change of the same tree) fits the view; a chosen search result comes into view:
          // after this drawing's run (the view's ticks are signals, not written from inside it)
          const m = props.model;
          if (m && fitted !== m.key.split(":")[0]) {
            fitted = m.key.split(":")[0]!;
            later(openView);
          }
          if (m && benchOn && !benching) bench();
          const f = props.focus;
          if (f && f.seq !== focused) {
            focused = f.seq;
            later(() => centre(f.id));
          }
          drawTree(props.probe?.onDraw?.(cx) ?? cx);
        }}
      />
      <Canvas class="absolute inset-0" style={{ pointerEvents: "none" }} accessibilityElementsHidden draw={(cx) => drawMarks(cx)} />

      <ZoomControls labels={{ zoomIn: tt("zoomIn"), zoomOut: tt("zoomOut"), fit: tt("fitTree") }} onZoom={zoomButtons} onFit={fit} />

      {/* POB's node tooltip, on the window's layer (never clipped by the tree view): an anchor over the hovered node,
          the tooltip to its right and below as POB has it, on the other side or against the window's edge without room */}
      <If when={hoveredNode()}>
        {(n) => (
          <View
            role="none"
            class="absolute"
            style={{ pointerEvents: "none", ...anchorBox(n()) }}
            tooltip={
              <Peek open variant="game" placement="right" align="start">
                <NodeTip
                  node={n()}
                  lines={props.tip}
                  maxHeight={Math.max(240, canvasSize().height)}
                  action={props.action}
                  allocated={props.alloc.has(n().id)}
                />
              </Peek>
            }
          />
        )}
      </If>
    </View>
  );
}

const KIND_LABEL: Record<NodeKind, string> = {
  normal: "Passive",
  notable: "Notable",
  keystone: "Keystone",
  mastery: "Mastery",
  jewel: "Jewel Socket",
  ascStart: "Ascendancy",
  classStart: "Class",
};

/** POB's tooltip lines worth showing here: its keyboard and mouse tips are about POB's own window. */
function shownLines(lines: TipLine[]): TipLine[] {
  const out = lines.filter((l) => l.sep || !/^\s*Tip:/.test(plain(l.text ?? "")));
  // the title is drawn as the header; empty lines and rules at either end go
  let a = 1;
  let b = out.length;
  while (a < b && (out[a]!.sep || !plain(out[a]!.text ?? "").trim())) a++;
  while (b > a && (out[b - 1]!.sep || !plain(out[b - 1]!.text ?? "").trim())) b--;
  return out.slice(a, b);
}

const sizeClass = (size: number | undefined) => ((size ?? 16) <= 14 ? "text-xs" : "text-sm");

// The node's name, POB's tooltip lines (its stats and what allocating it changes), and what a click does; it follows
// the pointer and turns away from the edges it would cross
function NodeTip(props: {
  node: PlacedNode;
  lines: TipLine[] | undefined;
  /** The most it may take: a longer tooltip keeps its start and is set smaller, then cut at the end. */
  maxHeight: number;
  action: string;
  allocated: boolean;
}) {
  // as the game draws a passive: its name on the header, its kind under it, POB's lines centred, what a click does
  // at the foot; a longer tooltip than the room scrolls
  return (
    <GameTip
      class="w-[420px]"
      title={
        <View class="items-center">
          <Text class={`font-display text-sm font-semibold ${props.allocated ? "text-primary" : "text-foreground"}`}>{tr(props.node.name) || "N/A"}</Text>
          <Text variant="caption" tone="muted">
            {tr(KIND_LABEL[props.node.kind])}
            {props.allocated ? ` · ${tt("allocated")}` : ""}
          </Text>
        </View>
      }
      tall
    >
      <Scroll style={{ maxHeight: Math.max(160, props.maxHeight - 120) }}>
        <If
          when={props.lines}
          else={
            <Text variant="caption" tone="muted" class="text-center">
              {tt("calculating")}
            </Text>
          }
        >
          {(lines) => <TipLines lines={shownLines(lines())} center />}
        </If>
      </Scroll>
      <If when={props.action}>
        <View class="mt-2 border-t border-game-tip-edge pt-1.5">
          <Text variant="caption" tone="muted" class="text-center">
            {props.action}
          </Text>
        </View>
      </If>
    </GameTip>
  );
}
