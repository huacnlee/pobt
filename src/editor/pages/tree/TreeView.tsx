// The passive tree drawn on one canvas from Path of Building's own layout: connections (lines and orbit arcs), nodes
// by kind, the allocated ones lit; drag to pan, wheel / two-finger swipe / pinch / buttons to zoom (as the classic tree), hover for POB's node tooltip, click to
// allocate or deallocate. Panning and zooming move animated values the drawing reads, so the tree is recorded again
// only when what it shows changes; hover, path and search marks are a second, light canvas on top. What is animated (the
// tree dimmed round a search's matches, the light of what was just taken) is a number the drawing reads, never a
// recording again.
import { displays } from "nsh/desktop";
import { type AnimatedNode, Canvas, computed, type CanvasRenderingContext2D, createAnimatedValue, effect, gpuView, Keyboard, OffscreenCanvas, cleanup, pixelRatio, platform, reduceMotion, resource, Scroll, signal, token, untracked, View } from "nsh";
import { GameTip, later, Peek, Text, ZoomControls } from "../../../ui";
import { ColoredText, plain } from "../../ColoredText";
import { TipLines } from "../../PobTip";
import { tr } from "../../i18n";
import { ART_SCALE, type Art, drawConnector, drawHovered, drawSized, drawSprite, drawTinted, loadTinted, paintTree, shiftedFor } from "./art";
import { type Box, type Boxed, boxed, within } from "./cull";
import { type Detail, detailOf, type ImageUse, imageUses, sameDetail } from "./detail";
import { artNodes, type AscShift, connectorsOf, type Edge, edgeKey, nodeAt, type NodeKind, type PlacedNode, type TreeModel } from "./model";
import { fitView, type Place, pobScale as scaleAt, shows, toTree as treePoint, zoomAbout as zoomed, zoomLimits } from "./view";
import { brackets, type Differences, differences, embers, gems, light, reach } from "./glyphs";
import { circles, drawWeaponSets, edgePath } from "./marks";
import { Recorder, type Scene, type Width } from "./record";
import { wheelAction } from "./wheel";
import { tt } from "./strings";
import { benchSeconds, DRAG_LAP, DRAG_RADIUS, MAX_LEVEL, runTreeBench, WHEEL_MS } from "./bench";
import { ON_WEB } from "../../../on-web";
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
  /** The match gone to: marked stronger, its mark lit once as it is reached. */
  match?: number;
  /** The node power of each node, 0 to 1: embers under its art. */
  power?: Map<number, number>;
  /** The nodes of the most power, the best first: a diamond over each. */
  best?: number[];
  /** What the tree compared takes differently. */
  differences?: Differences;
  hovered: number | null;
  /** POB's tooltip of the hovered node, once read. */
  tip: TipLine[] | undefined;
  /** `shift`: Shift is held (a path traced by hand). */
  onHover: (id: number | null, shift: boolean) => void;
  onPick: (id: number) => void;
  /** Shift was let go. */
  onShiftUp?: () => void;
  /** The node's menu is asked for, at a place of the window. */
  onMenu?: (id: number, at: { x: number; y: number }) => void;
  /** Handed what moves the view: the whole tree, or some of its nodes brought into view. */
  controls?: (to: TreeControls) => void;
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

/** What moves the tree's view from outside it. */
export type TreeControls = { fit: () => void; bring: (ids: number[]) => void };

const TAU = Math.PI * 2;

/** How much of the tree's light goes while a search has matches, and how long that takes, in ms. */
const DIMMED = 0.62;
const DIM_MS = 180;

/** How long what was just taken, or gone to, stays lit, in ms; and the most passives lit so (more is another tree). */
const GLOW_MS = 700;
const GLOW_MOST = 40;

/** The tree drawn by the GPU (ext/pobt-native's tree_gpu.rs) from recordings of it, each frame where the view is. */
const GpuTree = gpuView<{ scene: Scene; notes: Scene; marks: Scene; flare: Scene; x: number; y: number; scale: number; sum: number; dim: number; glow: number }, { ready: null }>("pobt/tree", {
  props: ["scene", "notes", "marks", "flare", "x", "y", "scale", "sum", "dim", "glow"],
  events: ["ready"],
});

/** Where the GPU draws it: Windows, whose canvas shows a zoom only once it rests. Elsewhere the canvas does. */
const ON_GPU = !ON_WEB && platform.os === "windows";

/** How long the GPU's first frame is waited for, in ms, before the canvas draws the tree instead; counted from when
 * the page is idle, as opening a build may hold it for seconds. */
const GPU_WAIT = 6000;

/** The width of a line: `screen` points and `world` tree units, as what is drawn on takes it. */
type Across = (screen: number, world?: number) => AnimatedNode;
const recorded = ((screen: number, world = 0): Width => ({ screen, world })) as unknown as Across;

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

/** The embers of node power, from the least to the most. */
const EMBERS = ["trim", "trim-hi", "gold"] as const;

/** How long the view rests before the art is drawn again for it, in ms. */
const REST = 120;

/** In a browser: how much further than the view the drawing of the tree goes, each side, of the view's width and height;
 * less where that would be more than `MOST` pixels. */
const BEYOND = 0.5;
const MOST = 32e6;

/** The time, in POB's units (GetTime × 0.00003), the jewel rings are drawn at: about 35° apart, a pair. */
const RING_TIME = 0.25;

export function TreeView(props: TreeViewProps) {
  // the view: screen = pan + scale × tree; animated values the canvases read natively, and their copy here for hit tests
  const panX = createAnimatedValue(0);
  const panY = createAnimatedValue(0);
  const scale = createAnimatedValue(0.03);
  const inv: AnimatedNode = createAnimatedValue(1).div(scale);
  /** Tells the GPU which x, y and scale are of one view (tree_gpu.rs `sum_of`). */
  const sum: AnimatedNode = panX.add(panY.mul(3)).add(scale.mul(1e6));
  /** How much the tree is dimmed under its marks, and how bright what was just taken is. */
  const dim = createAnimatedValue(0);
  const glow = createAnimatedValue(0);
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

  const pobScale = (level: number) => (props.model ? scaleAt(props.model, size, level) : 0);
  const limits = () => (props.model && size.width ? zoomLimits(props.model, size) : { min: 0.01, max: 0.6 });

  const setView = (x: number, y: number, s: number) => {
    view = { x, y, s };
    panX.set(x);
    panY.set(y);
    scale.set(s);
    viewTick.set(++ticks);
    if (ON_WEB && !covered()) lay();
    rested();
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
    if (!was.width || fitted === null) return;
    const k = props.model ? scaleAt(props.model, to, 0) / scaleAt(props.model, was, 0) : 1;
    setView(to.width / 2 - (was.width / 2 - view.x) * k, to.height / 2 - (was.height / 2 - view.y) * k, view.s * k);
  };

  // In a browser a canvas runs all its commands again at each change of a value they read, the whole tree's thousands at
  // each step of a drag. There the tree is drawn on a sheet larger than the view, for one place of it (`sheet`), and the
  // sheet is moved and scaled with the view; it is drawn again once the view goes past it, or rests at another scale.
  const sheet = signal<(Place & { width: number; height: number; mx: number; my: number }) | undefined>(undefined);
  /** Whether all of the tree there is in the view is on the sheet. */
  const covered = () => {
    const m = props.model;
    const at = untracked(sheet);
    if (!m || !at || at.width !== size.width || at.height !== size.height) return false;
    const k = view.s / at.s;
    const has = (pan: number, was: number, side: number, margin: number, lo: number, hi: number) =>
      Math.max(0, pan + lo * view.s) >= pan - k * (was + margin) - 1 && Math.min(side, pan + hi * view.s) <= pan + k * (side + margin - was) + 1;
    return has(view.x, at.x, size.width, at.mx, m.bounds.x0, m.bounds.x1) && has(view.y, at.y, size.height, at.my, m.bounds.y0, m.bounds.y1);
  };
  /** Draws the sheet for the view as it is. */
  const lay = () => {
    // not before the first view of a tree is chosen
    if (!size.width || !size.height || fitted === null) return;
    const { width, height } = size;
    const most = (Math.sqrt(MOST / (width * height * untracked(pixelRatio) ** 2)) - 1) / 2;
    const beyond = Math.max(0, Math.min(BEYOND, most));
    sheet.set({ ...view, width, height, mx: Math.round(width * beyond), my: Math.round(height * beyond) });
  };
  /** At rest: at the view's own scale, and with room again to move. */
  const settle = () => {
    const at = untracked(sheet);
    if (!at) return;
    const far = Math.abs(view.x - at.x) > at.mx / 2 || Math.abs(view.y - at.y) > at.my / 2;
    if (Math.abs(view.s / at.s - 1) > 1e-6 || far || !covered()) lay();
  };
  /** The sheet as the view has it now: its corner, and how much it is stretched, following the animated values. */
  const laid = (at: Place & { mx: number; my: number }) => {
    const k = scale.div(at.s);
    return [{ translateX: panX.add(at.mx).sub(k.mul(at.x + at.mx)) }, { translateY: panY.add(at.my).sub(k.mul(at.y + at.my)) }, { scale: k }];
  };

  // The copy of each image of the art the canvases draw (detail.ts): for the view it rests on, set once its images are
  // decoded, so the tree is drawn again only when the view needs others. Panning and zooming draw what there is.
  const detail = signal<{ data: Art["data"]; of: Detail } | undefined>(undefined);
  /** Who draws the tree: the GPU, once its first frame is out, or the canvas (undefined: not known yet). */
  const onGpu = signal<boolean | undefined>(ON_GPU && !props.probe ? undefined : false);
  effect(() => {
    // a hidden page has no frames to wait for
    if (onGpu() !== undefined || props.shown === false || !canvasSize().width) return;
    // in short steps: one long wait would be over at once after the page was held up, the first frame's word behind it
    let left = GPU_WAIT / 250;
    const late = setInterval(() => {
      if (--left > 0) return;
      clearInterval(late);
      console.warn("The GPU drew no passive tree: the canvas does, less smoothly.");
      onGpu.set(false);
    }, 250);
    cleanup(() => clearInterval(late));
  });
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
    if (!m || !art || onGpu() !== false) return;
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
    resting = setTimeout(() => {
      if (ON_WEB) settle();
      void untracked(choose);
    }, REST);
  };
  cleanup(() => {
    clearTimeout(resting);
    choosing++;
  });
  effect(() => {
    // another tree, size or screen, or the page shown or hidden
    void [props.model, props.art, props.shown, canvasSize(), pixelRatio(), onGpu()];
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
    const v = fitView(m.bounds, size);
    fitted = m.key.split(":")[0]!;
    setView(v.x, v.y, v.s);
    // a view gone to at once is sharp at once
    if (ON_WEB) lay();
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
    const place = { x: size.width / 2 + (v?.x ?? 0), y: size.height / 2 + (v?.y ?? 0), s };
    // its offset is in the pixels of the window it was saved in: in another it may show none of the build
    const taken = [...props.alloc].flatMap((id) => m.byId.get(id) ?? []);
    if (taken.length && !shows(place, size, taken)) {
      fit();
      return;
    }
    fitted = m.key.split(":")[0]!;
    setView(place.x, place.y, place.s);
  };

  const zoomAbout = (px: number, py: number, factor: number) => {
    const v = zoomed(view, px, py, factor, limits());
    setView(v.x, v.y, v.s);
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

  /** Brings `ids` into view together, no closer than a node is read at. */
  const bring = (ids: number[]) => {
    const m = props.model;
    const nodes = ids.flatMap((id) => m?.byId.get(id) ?? []);
    if (!nodes.length || !size.width || !size.height) return;
    const room = 500;
    const xs = nodes.map((n) => n.x);
    const ys = nodes.map((n) => n.y);
    const v = fitView({ x0: Math.min(...xs) - room, y0: Math.min(...ys) - room, x1: Math.max(...xs) + room, y1: Math.max(...ys) + room }, size);
    const s = Math.min(v.s, limits().max, 0.3);
    setView(size.width / 2 - (size.width / 2 - v.x) * (s / v.s), size.height / 2 - (size.height / 2 - v.y) * (s / v.s), s);
    if (ON_WEB) lay();
  };
  props.controls?.({ fit, bring });

  // a search with matches dims the rest of the tree
  effect(() => {
    const to = props.matches.size ? DIMMED : 0;
    if (untracked(reduceMotion)) dim.set(to);
    else void dim.timing(to, { duration: DIM_MS, easing: "easeOut" });
  });

  // what was just taken, or the match gone to, lights up once and fades
  const flared = signal<{ nodes: PlacedNode[]; edges: Edge[]; match?: PlacedNode }>({ nodes: [], edges: [] });
  const flash = (what: { nodes: PlacedNode[]; edges: Edge[]; match?: PlacedNode }) => {
    if (untracked(reduceMotion)) return;
    flared.set(what);
    glow.set(1);
    void glow.timing(0, { duration: GLOW_MS, easing: "easeOut" });
  };
  let had: { key: string; alloc: Set<number> } | undefined;
  effect(() => {
    const m = props.model;
    const alloc = props.alloc;
    if (!m) return;
    const before = had;
    had = { key: m.key.split(":")[0]!, alloc };
    if (!before || before.key !== had.key || !before.alloc.size) return;
    const taken = [...alloc].filter((id) => !before.alloc.has(id));
    // many at once, or some gone as well, is another tree rather than a path taken
    if (!taken.length || taken.length > GLOW_MOST || [...before.alloc].some((id) => !alloc.has(id))) return;
    const of = new Set(taken);
    later(() =>
      flash({
        nodes: taken.flatMap((id) => m.byId.get(id) ?? []),
        edges: m.edges.filter((e) => (of.has(e.a) && alloc.has(e.b)) || (of.has(e.b) && alloc.has(e.a))),
      }),
    );
  });
  let reached: number | undefined;
  effect(() => {
    const id = props.match;
    const n = id === undefined ? undefined : props.model?.byId.get(id);
    if (id !== reached && n) later(() => flash({ nodes: [], edges: [], match: n }));
    reached = id;
  });

  const toTree = (p: { x: number; y: number }) => treePoint(view, p);

  /** The node the pointer was last over, and whether Shift was held: told again only when either changes. */
  let shifted = false;
  const hover = (p: { x: number; y: number }, shift = shifted) => {
    const m = props.model;
    if (!m || dragging) return;
    const t = toTree(p);
    const id = nodeAt(m, t.x, t.y)?.id ?? null;
    if (id !== props.hovered || shift !== shifted) {
      if (shifted && !shift) props.onShiftUp?.();
      shifted = shift;
      props.onHover(id, shift);
    }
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
  const onKeyUp = (key: string) => {
    if (key !== "Shift" || !shifted) return;
    shifted = false;
    props.onShiftUp?.();
  };

  // what the tree shows, in PassiveTreeView:Draw's order with POB's own art: the background, the class's art, group
  // backgrounds; masteries and effects (layer 15); connectors (layer 20); the other nodes, socketed jewels and jewel
  // radius rings (layer 25). The whole tree is recorded, and only again when the allocation, the art, the jewels or
  // the class changes: the drawing reads no view, so panning and zooming only move the animated values its
  // `save → translate(pan) → scale(zoom) → … → restore` reads, and NSH moves its tiles (line widths follow the zoom
  // through `inv`, shown once the zoom rests).
  /** Draws `draw` shifted where the build's ascendancy is shown, when `asc` is it. */
  const atAsc = (cx: CanvasRenderingContext2D, asc: string | undefined, draw: () => void) => shiftedFor(cx, props.ascShift, asc, draw);

  /** Draws the tree; `at`: for one place of the view, not following it, and only what is on the sheet there. */
  const drawTree = (cx: CanvasRenderingContext2D, at?: Place & { width: number; height: number; mx: number; my: number }) => {
    const m = props.model;
    if (!m) return;
    const across: Across = at ? ((screen: number, world = 0) => screen / at.s + world) as unknown as Across : width;
    cx.save();
    if (at) {
      cx.translate(at.x + at.mx, at.y + at.my);
      cx.scale(at.s, at.s);
    } else {
      cx.translate(panX, panY);
      cx.scale(scale, scale);
    }
    cx.lineCap = "round";
    const art = props.art;
    if (art) {
      drawn = new Set();
      drawArt(cx, m, { ...detailed(m, art), drawn }, at && { x0: (-at.x - at.mx) / at.s, y0: (-at.y - at.my) / at.s, x1: (at.width + at.mx - at.x) / at.s, y1: (at.height + at.my - at.y) / at.s }, across);
    } else drawPlain(cx, m, across);
    if (props.weaponSets) drawWeaponSets(cx, m, props.alloc, props.weaponSets, across);
    cx.restore();
  };

  /** The boxes of the tree's art, made once for a tree, its art and its jewels'. */
  let boxes: { model: TreeModel; data: Art["data"]; over: number; of: Boxed } | undefined;
  const boxesOf = (m: TreeModel, art: Art): Boxed => {
    const over = Math.max(0, ...props.jewels.map((j) => {
      const sp = art.data.sprites[(art.data.named[j[1]] ?? 0) - 1];
      return sp ? Math.max(sp[5], sp[6]) * (art.data.artScale ?? ART_SCALE) : 0;
    }));
    if (boxes?.model !== m || boxes.data !== art.data || boxes.over !== over) boxes = { model: m, data: art.data, over, of: boxed(art, m, props.ascShift, over) };
    return boxes.of;
  };

  /** `box`: draws only what is within it. */
  const drawArt = (cx: CanvasRenderingContext2D, m: TreeModel, art: Art, box: Box | undefined, across: Across) => {
    const part = box && within(boxesOf(m, art), art.data, box);
    const alloc = props.alloc;
    const tint = props.tint;
    const tints = tint?.size ? tinted() : undefined;
    const own = new Set(props.ascendancies);
    const jewels = jewelsById();
    paintTree(cx, part ? { ...art, data: part.data } : art, {
      classId: props.classId,
      own,
      bounds: box ?? m.bounds,
      nodes: part?.nodes ?? artNodes(m, art),
      on: (id) => shownOn(m.byId.get(id)!),
      connector: connectorsOf(m, alloc),
      at: (asc, draw) => atAsc(cx, asc, draw),
      under: () => {
        const power = props.power;
        if (power?.size) embers(cx, [...power].flatMap(([id, v]) => { const n = m.byId.get(id); return n && !alloc.has(id) ? [{ n, power: v }] : []; }), EMBERS.map((c) => token(c)));
        light(cx, m.edges.filter((e) => alloc.has(e.a) && alloc.has(e.b)), token("gold"), across);
      },
      // a node's base art, in its colour where POB tints it
      base: (id, sprite, x, y) => {
        const c = tint?.get(id);
        return !!c && drawTinted(cx, art, tints, sprite, c, x, y);
      },
      over: (id) => {
        const j = jewels.get(id);
        return j?.[1] ? art.data.named[j[1]] : undefined;
      },
    });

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

  // without POB's art (until it has loaded): lines, arcs and circles
  const drawPlain = (cx: CanvasRenderingContext2D, m: TreeModel, across: Across) => {
    const alloc = props.alloc;
    const on: Edge[] = [];
    const off: Edge[] = [];
    for (const e of m.edges) (alloc.has(e.a) && alloc.has(e.b) ? on : off).push(e);
    for (const [list, colour, w] of [
      [off, token("muted-foreground"), across(1.5, 8)],
      [on, token("primary"), across(2, 14)],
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
      cx.lineWidth = across(1, 4);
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
  // socket's radii
  const drawMarks = (cx: CanvasRenderingContext2D) => {
    const m = props.model;
    if (!m || onGpu() !== false) return;
    // the dimmed tree: the background's colour over it, below its marks
    cx.globalAlpha = dim as unknown as number;
    cx.fillStyle = token("background");
    cx.fillRect(0, 0, canvasSize().width, canvasSize().height);
    cx.globalAlpha = 1;
    cx.translate(panX, panY);
    cx.scale(scale, scale);
    cx.lineCap = "round";
    const art = props.art && detailed(m, props.art);
    paintNotes(cx, m, art, width);
    paintMarks(cx, m, art, width);
    paintFlare(cx, width, (alpha) => glow.mul(alpha) as unknown as number);
  };
  const paintMarks = (cx: CanvasRenderingContext2D, m: TreeModel, art: Art | undefined, width: Across) => {
    const hovered = props.hovered;
    const alloc = props.alloc;

    const path = new Set(props.hoverPath);
    if (path.size) {
      // getState: Intermediate where both ends are allocated or on the path (and not both allocated); the path holds
      // the hovered node, unless it is one traced by hand the pointer has left
      const lit = (id: number) => alloc.has(id) || path.has(id);
      const plainEdges: Edge[] = [];
      for (const id of path) {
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
        drawHovered(cx, art, s, alloc.has(h.id), h.x, h.y);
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
  };

  // what is said of the tree besides the pointer's: a search's matches, bright over the dimmed tree and each in a diamond
  // bracket; what the tree compared takes differently; the passives of the most power
  const paintNotes = (cx: CanvasRenderingContext2D, m: TreeModel, art: Art | undefined, width: Across) => {
    const alloc = props.alloc;
    const found = [...props.matches].flatMap((id) => m.byId.get(id) ?? []);
    if (art) {
      for (const n of found) {
        const s = art.byNode.get(n.id);
        if (!s) continue;
        drawSprite(cx, art, s.baseOn, n.x, n.y);
        drawSprite(cx, art, alloc.has(n.id) ? s.frameOn : s.frameOff, n.x, n.y);
      }
    }
    brackets(cx, found.filter((n) => n.id !== props.match), token("gold"), width);
    const at = props.match === undefined ? undefined : m.byId.get(props.match);
    if (at) brackets(cx, [at], token("gold"), width, true);
    if (props.differences) differences(cx, m.byId, props.differences, { theirs: token("gold"), ours: token("destructive"), changed: token("foreground") }, width);
    const best = (props.best ?? []).flatMap((id) => m.byId.get(id) ?? []);
    if (best.length) {
      brackets(cx, best, token("trim-hi"), width);
      gems(cx, best.map((n, i) => [n.x, n.y - reach(n) - 40, 62 - i * 8]), token("gold"), width);
    }
  };
  /** What was just taken, or gone to; `strength`: an alpha of it as it fades. */
  const paintFlare = (cx: CanvasRenderingContext2D, width: Across, strength: (alpha: number) => number) => {
    const { nodes, edges, match } = flared();
    light(cx, edges, token("gold"), width, strength);
    if (nodes.length) {
      cx.strokeStyle = token("gold");
      for (const [grow, w, alpha] of [[26, 44, 0.25], [8, 14, 0.8]] as const) {
        cx.globalAlpha = strength(alpha);
        circles(cx, nodes, grow);
        cx.lineWidth = width(0, w);
        cx.stroke();
      }
    }
    if (match) {
      cx.globalAlpha = strength(0.55);
      gems(cx, [[match.x, match.y, reach(match)]], token("gold"), width);
    }
    cx.globalAlpha = 1;
  };

  /** Apart from `onGpu`, so the GPU's first frame has nothing recorded again. */
  const onCanvas = computed(() => onGpu() === false);
  /** Recordings for the GPU. A hidden page's stays as it was. */
  const record = (draw: (cx: CanvasRenderingContext2D, m: TreeModel, art: Art | undefined) => void) =>
    computed<Scene>((before) => {
      const m = props.model;
      if (onCanvas() || !m || (props.shown === false && before)) return before ?? { images: [], items: [] };
      const art = props.art;
      const copies = new Map(art?.data.images.map((img, i) => [art.urls[i]!, img.smaller]));
      const cx = new Recorder((url) => copies.get(url));
      draw(cx as unknown as CanvasRenderingContext2D, m, art);
      return cx.scene();
    });
  const scene = record((cx, m, art) => {
    if (art) drawArt(cx, m, art, undefined, recorded);
    else drawPlain(cx, m, recorded);
    if (props.weaponSets) drawWeaponSets(cx, m, props.alloc, props.weaponSets, recorded);
  });
  const notes = record((cx, m, art) => paintNotes(cx, m, art, recorded));
  const marks = record((cx, m, art) => paintMarks(cx, m, art, recorded));
  const flare = record((cx) => paintFlare(cx, recorded, (alpha) => alpha));

  /** The GPU's picture is as large as the largest screen, and the view shows its part of it. NSH stretches the last
   * frame over a new size until the next is out, which would squash the tree at each step of a window being resized:
   * this way its size stays. */
  const sheetSize = () => {
    const all = displays().map((d) => d.bounds.size);
    return { width: Math.max(canvasSize().width, ...all.map((b) => b.width)), height: Math.max(canvasSize().height, ...all.map((b) => b.height)) };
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
      <If when={ON_WEB ? sheet() : undefined}>
        {(at) => (
          <Canvas
            accessibilityElementsHidden
            style={{ position: "absolute", pointerEvents: "none", left: -at().mx, top: -at().my, width: at().width + at().mx * 2, height: at().height + at().my * 2, transformOrigin: "0 0", transform: laid(at()) }}
            draw={(cx) => drawTree(props.probe?.onDraw?.(cx) ?? cx, at())}
          />
        )}
      </If>
      <If when={ON_GPU && onGpu() !== false}>
        <GpuTree
          accessibilityElementsHidden
          class="absolute left-0 top-0"
          style={{ pointerEvents: "none", ...sheetSize() }}
          scene={scene()}
          notes={notes()}
          marks={marks()}
          flare={flare()}
          x={panX}
          y={panY}
          scale={scale}
          sum={sum}
          dim={dim}
          glow={glow}
          onReady={() => onGpu.set(true)}
        />
      </If>
      <Canvas
        accessibilityLabel={tt("treeLabel")}
        accessibilityHint={tt("treeHint")}
        focusable
        captureKeys={["left", "right", "up", "down"]}
        onKeyDown={(e) => onKey(e.key)}
        onKeyUp={(e) => onKeyUp(e.key)}
        pan={{ x: panX, y: panY }}
        onPanStart={() => {
          Keyboard.dismiss();
          dragging = true;
          grabbing.set(true);
          props.onHover(null, shifted);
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
          hover(e.position, e.modifiers.shift);
        }}
        onMouseLeave={() => props.onHover(null, shifted)}
        onContextMenu={(e) => {
          const m = props.model;
          if (!m || dragging) return;
          const t = toTree(e.position);
          // from the keyboard: the node brought into view
          const id = e.pointerType === null ? props.hovered : nodeAt(m, t.x, t.y)?.id;
          if (id !== null && id !== undefined) props.onMenu?.(id, e.pagePosition);
        }}
        onPress={(e) => {
          // the page's keys (f, h, a, p) follow the press, not the search still being typed in
          Keyboard.dismiss();
          const m = props.model;
          if (!m || dragging) return;
          const t = toTree(e.position);
          const n = nodeAt(m, t.x, t.y);
          if (n) props.onPick(n.id);
        }}
        onLayout={({ bounds }) => {
          resized({ width: bounds.size.width, height: bounds.size.height });
          canvasSize.set(size);
        }}
        style={{ cursor: grabbing() ? "grabbing" : props.hovered !== null ? "pointer" : "grab" }}
        class="absolute inset-0 focus-visible:border-2 focus-visible:border-ring"
        draw={(cx, area) => {
          size = { width: area.width, height: area.height };
          if (size.width !== placed.width || size.height !== placed.height) later(() => resized(size));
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
          if (!ON_WEB && onGpu() === false) drawTree(props.probe?.onDraw?.(cx) ?? cx);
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
          <Text class={`text-sm font-semibold ${props.allocated ? "text-primary" : "text-foreground"}`}>{tr(props.node.name) || "N/A"}</Text>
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
