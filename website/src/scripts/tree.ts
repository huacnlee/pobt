// The passive tree of a guide's page: one canvas for all its chapters, moved to the place of the one shown, with that
// chapter's passives lit. The game's tree is loaded as it comes near the screen. Dragging moves it and a press on a
// passive shows its card; the wheel scrolls the page until the tree has been pressed, and again after Escape or once
// the pointer is elsewhere.
import type { PlacedNode } from "../../../src/editor/pages/tree/layout";
import { wheelAction } from "../../../src/editor/pages/tree/wheel";
import type { ChapterTree, NamedNode, TreeOfGuide } from "../lib/guide-tree";
import type { Card } from "../lib/guides";
import { readTree, type TreeFile, type WordsFile, wordsOf } from "../lib/tree-data";
import { all } from "./bar";
import type { Cards } from "./cards";
import { type Box, TreeCanvas } from "./tree-canvas";
import { TreeImages } from "./tree-images";

type Kind = PlacedNode["kind"];
type View = "part" | "whole" | "ascend";
/** The tree of the page, for the tests to measure. */
export interface LiveTree {
  canvas: TreeCanvas;
  images: TreeImages;
  view: (v: View, ms?: number) => void;
}

/** How near a finger or the pointer must come to a passive, in points: half of what a finger is given. */
const FINGER = 22;
const POINTER = 9;
/** Round a chapter's passives, in the tree's units, and the least it shows across. */
const ROOM = { poe1: [420, 2300], poe2: [620, 3400] } as const;
/** The bytes of decoded art kept: less where the pointer is a finger, on a phone. */
const MOST = matchMedia("(pointer: coarse)").matches ? 96e6 : 224e6;
const GLIDE = matchMedia("(prefers-reduced-motion: reduce)").matches ? 0 : 420;

const json = async <T>(url: string): Promise<T> => {
  const answer = await fetch(url);
  if (!answer.ok) throw new Error(`${answer.status} ${url}`);
  return (await answer.json()) as T;
};

export function startTree(cards: Cards): void {
  const root = document.getElementById("tree");
  if (!root) return;
  const guide = JSON.parse(document.getElementById("tree-data")!.textContent!) as TreeOfGuide & { kinds: Record<Kind | "ascendancy", string> };
  const slots = all<HTMLElement>(".tree-slot");

  // ---- the chapter shown: the one whose place has a size
  let chapter: ChapterTree | undefined;
  let changed = () => {};
  const placed = () => {
    const slot = slots.find((s) => s.offsetWidth > 0);
    if (!slot) return;
    const next = guide.chapters[slot.dataset.stage!]![slot.dataset.variant as "start" | "rich"];
    if (root.parentElement !== slot) slot.append(root);
    if (next === chapter) return;
    chapter = next;
    changed();
  };
  const seen = new ResizeObserver(placed);
  for (const s of slots) seen.observe(s);
  placed();

  let loading: Promise<void> | undefined;
  const near = new IntersectionObserver((list) => {
    if (!list.some((e) => e.isIntersecting)) return;
    loading ??= load().catch((e: unknown) => {
      // the picture stays; the next time it comes near, once more
      loading = undefined;
      console.warn(e);
    });
  }, { rootMargin: "700px" });
  near.observe(root);

  async function load() {
    const language = document.documentElement.lang === "en" ? "en" : "zh-CN";
    const words = json<WordsFile>(`${guide.root}words.${language}.json`);
    words.catch(() => {});
    const file = await json<TreeFile>(`${guide.root}tree.json`);
    let live: LiveTree | undefined;
    // a drawing for all that comes at once, and one in between when it takes long
    let timer = 0;
    const images = new TreeImages(MOST, (left) => {
      if (!live || (timer && left)) return;
      clearTimeout(timer);
      timer = window.setTimeout(() => {
        timer = 0;
        live!.canvas.refresh();
      }, left ? 250 : 0);
    });
    const tree = readTree(file, guide.root, guide.ascendancy);
    await images.small(tree.art.data.images);
    live = show(tree, images, words.then((w) => wordsOf(w, file, tree.ascendancy)));
    near.disconnect();
  }

  function show(tree: ReturnType<typeof readTree>, images: TreeImages, words: Promise<ReturnType<typeof wordsOf>>): LiveTree {
    const element = root!.querySelector("canvas")!;
    const anchor = root!.querySelector<HTMLElement>(".tree-at")!;
    const hint = root!.querySelector<HTMLElement>(".tree-hint")!;
    const done = root!.querySelector<HTMLElement>(".tree-done")!;
    const canvas = new TreeCanvas(element, tree, guide.classId, images);
    const { model } = tree;
    const game = document.body.dataset.game as keyof typeof ROOM;
    const ascStart = model.nodes.find((n) => n.kind === "ascStart" && n.ascendancy === tree.ascendancy)?.id;

    // ---- the views
    let view: View | null = "part";
    const buttons = all<HTMLButtonElement>("[data-view]", root!);
    const boxOf = (ids: number[], pad: number, least: number): Box => {
      const at = ids.map((id) => model.byId.get(id)!);
      const [xs, ys] = [at.map((n) => n.x), at.map((n) => n.y)];
      const box = { x0: Math.min(...xs) - pad, y0: Math.min(...ys) - pad, x1: Math.max(...xs) + pad, y1: Math.max(...ys) + pad };
      const wide = Math.max(0, least - (box.x1 - box.x0)) / 2;
      return { ...box, x0: box.x0 - wide, x1: box.x1 + wide };
    };
    const [pad, least] = ROOM[game];
    const boxes: Record<View, () => Box> = {
      part: () => boxOf(chapter!.now.length ? [...chapter!.now, ...chapter!.joints] : [guide.start, ...chapter!.had], pad, least),
      whole: () => {
        const b = canvas.bounds;
        const room = (b.x1 - b.x0) * 0.015;
        return { x0: b.x0 - room, y0: b.y0 - room, x1: b.x1 + room, y1: b.y1 + room };
      },
      ascend: () => boxOf(model.nodes.filter((n) => n.ascendancy === tree.ascendancy).map((n) => n.id), 160, 0),
    };
    const mark = (v: View | null) => {
      view = v;
      for (const b of buttons) b.setAttribute("aria-pressed", String(b.dataset.view === v));
    };
    const go = (v: View, ms = GLIDE) => {
      mark(v);
      cards.hide(anchor);
      canvas.glide(canvas.viewOf(boxes[v]()), ms);
    };
    /** The reader moves it: it is none of the views any more. */
    const own = () => {
      if (view) mark(null);
      if (cards.of() === anchor) cards.hide(anchor);
    };
    for (const b of buttons) b.addEventListener("click", () => go(b.dataset.view as View));

    // ---- the chapter
    let named = new Map<number, NamedNode>();
    const light = () => {
      const c = chapter!;
      named = new Map(c.named.map((n) => [n.id, n]));
      const start = c.ascHad.length + c.ascNow.length && ascStart !== undefined ? [ascStart] : [];
      canvas.light({ had: new Set([guide.start, ...start, ...c.had, ...c.ascHad]), now: new Set([...c.now, ...c.ascNow]), sets: c.sets && { colours: guide.colours, of: new Map(c.sets.flatMap((ids, i) => ids.map((id) => [id, i + 1] as const))) } });
      const ascend = buttons.find((b) => b.dataset.view === "ascend")!;
      ascend.hidden = !start.length;
    };
    changed = () => {
      light();
      hovered(null);
      go(view === "whole" ? "whole" : "part", root!.offsetParent ? GLIDE : 0);
    };

    // ---- a passive's card
    let text: ReturnType<typeof wordsOf> | undefined;
    void words.then((w) => (text = w), () => {});
    const cardOf = (n: PlacedNode, better: () => void): Card | null => {
      const [en, cn, tw, ...stats] = text?.(n.id) ?? [];
      if (!en) return null;
      const title = document.documentElement.lang === "en" ? en : cn!;
      const kind = n.ascendancy && n.kind !== "ascStart" ? guide.kinds.ascendancy : guide.kinds[n.kind];
      return { kind: "passive", title, what: kind, text: stats, how: named.get(n.id)?.why ?? [], names: { en, cn: cn!, ...(tw && { tw }) }, picture: canvas.icon(n, better) };
    };
    const point = (n: PlacedNode, pinned: boolean) => {
      const card = cardOf(n, () => over === n.id && cards.picture(anchor, canvas.icon(n, () => {})!));
      if (!card) return;
      const { x, y, r } = canvas.placeOf(n);
      const half = Math.max(r, 8);
      Object.assign(anchor.style, { left: `${x - half}px`, top: `${y - half}px`, width: `${half * 2}px`, height: `${half * 2}px` });
      cards.show(anchor, card, pinned);
    };
    let over: number | null = null;
    /** Passives pointed at from the page: a name's in the list beside the tree. */
    let marked: number | null = null;
    function hovered(n: PlacedNode | null) {
      if ((n?.id ?? null) === over) return;
      over = n?.id ?? null;
      element.classList.toggle("on", !!n);
      canvas.draw();
    }
    cards.left(anchor, () => hovered(null));

    // ---- over the tree: the passive pointed at, and the numbers of the chapter's
    const body = getComputedStyle(document.body).fontFamily;
    canvas.over = (cx) => {
      if (over !== null) canvas.drawHovered(cx, over);
      const p = marked !== null ? model.byId.get(marked) : undefined;
      if (p) {
        const { x, y, r } = canvas.placeOf(p);
        cx.beginPath();
        cx.arc(x, y, Math.max(r * 1.35, 12), 0, Math.PI * 2);
        cx.lineWidth = 3;
        cx.strokeStyle = "#fff6e0";
        cx.stroke();
      }
      cx.font = `700 ${Math.round(badge() * 1.15)}px ${body}`;
      cx.textAlign = "center";
      cx.textBaseline = "middle";
      for (const { node, item, x, y, size } of badges()) {
        cx.beginPath();
        cx.arc(x, y, size, 0, Math.PI * 2);
        cx.fillStyle = item.own ? "#cfe3f2" : "#d8bd85";
        cx.shadowColor = "#000";
        cx.shadowBlur = 6;
        cx.fill();
        cx.shadowBlur = 0;
        cx.fillStyle = "#140d05";
        cx.fillText(String(item.n), x, y + size * 0.07);
        if (node.id !== over) continue;
        cx.lineWidth = 2;
        cx.strokeStyle = "#fff6e0";
        cx.stroke();
      }
    };
    const badge = () => Math.min(14, Math.max(9, 8 + canvas.view.s * 20));
    /** Which way of its passive each number stands, for the scale they were last put for. */
    let ways: { s: number; of: Map<number, number>; for: typeof named } | undefined;
    /** The numbers, each beside its passive, clear of it and as far as can be of the others and of the way. */
    function badges() {
      const size = badge();
      const { s } = canvas.view;
      const spot = (node: PlacedNode, way: number) => {
        const { x, y, r } = canvas.placeOf(node);
        const far = r * 1.25 + size + 2;
        return { x: x + Math.cos(way) * far, y: y + Math.sin(way) * far };
      };
      const all = [...named.values()].flatMap((item) => (item.n && model.byId.has(item.id) ? [{ item, node: model.byId.get(item.id)! }] : []));
      if (ways?.s !== s || ways.for !== named) {
        ways = { s, of: new Map(), for: named };
        const put: { x: number; y: number }[] = [];
        for (const { node } of all) {
          const reach = (node.r * 2 + 260) + (size * 4) / s;
          const near = model.nodes.filter((m) => m !== node && Math.abs(m.x - node.x) < reach && Math.abs(m.y - node.y) < reach).map((m) => ({ ...canvas.placeOf(m), lit: canvas.isLit(m.id) }));
          const joined = model.edges.filter((e) => e.a === node.id || e.b === node.id).map((e) => model.byId.get(e.a === node.id ? e.b : e.a)!).map((m) => Math.atan2(m.y - node.y, m.x - node.x));
          const cost = (way: number) => {
            const p = spot(node, way);
            const over = (q: { x: number; y: number }, r: number) => Math.max(0, size + r + 1 - Math.hypot(q.x - p.x, q.y - p.y));
            let sum = 0;
            for (const m of near) sum += over(m, m.r) * (m.lit ? 3 : 1);
            for (const q of put) sum += over(q, size) * 4;
            for (const a of joined) sum += Math.max(0, 0.7 - Math.abs(Math.atan2(Math.sin(a - way), Math.cos(a - way)))) * size * 2;
            return sum;
          };
          // up and to the right first
          const way = [-1, 0, -2, -3, 1, 3, 4, 2].map((k) => (k * Math.PI) / 4).reduce((best, w) => (cost(w) < cost(best) - 0.01 ? w : best));
          ways.of.set(node.id, way);
          put.push(spot(node, way));
        }
      }
      return all.map(({ item, node }) => ({ item, node, size, ...spot(node, ways!.of.get(node.id)!) }));
    }
    /** The passive at a point: its number is it too. */
    const nodeAt = (x: number, y: number, reach: number) => {
      const b = badges().find((q) => Math.hypot(q.x - x, q.y - y) <= q.size);
      if (b) return b.node;
      const n = canvas.at(x, y, reach);
      return n && n.kind !== "classStart" && n.kind !== "ascStart" ? n : undefined;
    };

    // ---- the pointer
    let hinting = 0;
    const open = (on: boolean) => {
      root!.classList.toggle("open", on);
      done.hidden = !on || !matchMedia("(pointer: coarse)").matches || root!.classList.contains("full");
      if (on) hint.hidden = true;
    };
    const isOpen = () => root!.classList.contains("open");
    const place = (e: { clientX: number; clientY: number }) => {
      const box = element.getBoundingClientRect();
      return { x: e.clientX - box.left, y: e.clientY - box.top };
    };
    const held = new Map<number, { x: number; y: number }>();
    let moved = false;
    element.addEventListener("pointerdown", (e) => {
      if (e.button) return;
      if (!held.size) moved = false;
      held.set(e.pointerId, place(e));
    });
    element.addEventListener("pointermove", (e) => {
      const p = place(e);
      const was = held.get(e.pointerId);
      if (!was) {
        if (e.pointerType === "touch" || cards.pinned()) return;
        const n = nodeAt(p.x, p.y, POINTER) ?? null;
        if (n?.id === over && n) return;
        hovered(n);
        if (n) point(n, false);
        else cards.leave(anchor);
        return;
      }
      if (!moved && Math.hypot(p.x - was.x, p.y - was.y) < (e.pointerType === "touch" ? 8 : 4)) return;
      // up or down, a finger scrolls the page: the browser takes it from here
      if (!moved && !isOpen() && e.pointerType === "touch" && held.size < 2 && Math.abs(p.y - was.y) >= Math.abs(p.x - was.x)) return;
      if (!moved) {
        moved = true;
        for (const id of held.keys()) element.setPointerCapture(id);
        element.classList.add("held");
        own();
        hovered(null);
      }
      const other = [...held].find(([id]) => id !== e.pointerId)?.[1];
      if (other) canvas.pinch(was, p, other);
      else canvas.pan(p.x - was.x, p.y - was.y);
      held.set(e.pointerId, p);
    });
    for (const end of ["pointerup", "pointercancel"] as const)
      element.addEventListener(end, (e) => {
        held.delete(e.pointerId);
        if (!held.size) element.classList.remove("held");
      });
    element.addEventListener("click", (e) => {
      // the end of a drag is no press of what is under it
      if (moved) return;
      open(true);
      const p = place(e);
      const n = nodeAt(p.x, p.y, (e as PointerEvent).pointerType === "touch" ? FINGER : POINTER) ?? null;
      const again = n && cards.pinned() && n.id === over;
      cards.hide(anchor);
      if (!n || again) return;
      hovered(n);
      point(n, true);
      // a finger has the card's button: a press of a mouse copies at once
      if ((e as PointerEvent).pointerType !== "touch") cards.copy(anchor);
    });
    element.addEventListener("pointerleave", (e) => {
      if (e.pointerType === "touch" || held.size) return;
      if (!cards.pinned()) cards.leave(anchor);
    });
    element.addEventListener(
      "wheel",
      (e) => {
        if (!isOpen() && !e.ctrlKey && !e.metaKey) {
          // the page scrolls: how to zoom is said for a moment
          hint.hidden = false;
          clearTimeout(hinting);
          hinting = window.setTimeout(() => (hint.hidden = true), 1600);
          return;
        }
        e.preventDefault();
        const p = place(e);
        own();
        hovered(null);
        // a browser gives a notch of a mouse as three lines, or in points
        const lines = e.deltaMode === 1;
        canvas.zoom(wheelAction({ deltaMode: lines ? "lines" : "pixels", delta: { y: lines ? e.deltaY / 3 : e.deltaY } }).zoom, p.x, p.y);
      },
      { passive: false },
    );
    document.addEventListener("pointerdown", (e) => root!.contains(e.target as Element) || document.getElementById("card")!.contains(e.target as Element) || full() || open(false));
    root!.addEventListener("pointerleave", (e) => e.pointerType === "mouse" && !held.size && !full() && !cards.pinned() && open(false));
    done.addEventListener("click", () => {
      cards.hide(anchor);
      open(false);
    });

    // ---- the whole screen
    const fullButton = root!.querySelector<HTMLButtonElement>('[data-tool="full"]')!;
    const full = () => root!.classList.contains("full");
    const fill = (on: boolean) => {
      if (on === full()) return;
      const s = canvas.view.s;
      cards.hide(anchor);
      root!.classList.toggle("full", on);
      fullButton.setAttribute("aria-pressed", String(on));
      const said = on ? root!.dataset.close! : root!.dataset.full!;
      fullButton.setAttribute("aria-label", said);
      fullButton.title = said;
      open(on);
      sized();
      if (view) go(view, 0);
      else if (!s) go("part", 0);
    };
    fullButton.addEventListener("click", () => {
      const on = !full();
      fill(on);
      // the page itself is made full screen, so a card still shows; a phone that cannot fills its window
      if (on) document.documentElement.requestFullscreen?.().catch(() => {});
      else if (document.fullscreenElement) void document.exitFullscreen();
    });
    document.addEventListener("fullscreenchange", () => document.fullscreenElement || fill(false));

    const tools: Record<string, () => void> = {
      in: () => (own(), canvas.zoom(1.4)),
      out: () => (own(), canvas.zoom(1 / 1.4)),
      fit: () => go(view ?? "part"),
    };
    for (const b of all<HTMLButtonElement>("[data-tool]", root!)) b.addEventListener("click", () => tools[b.dataset.tool!]?.());
    element.addEventListener("keydown", (e) => {
      const step = 80;
      const keys: Record<string, () => void> = {
        ArrowLeft: () => (own(), canvas.pan(step, 0)),
        ArrowRight: () => (own(), canvas.pan(-step, 0)),
        ArrowUp: () => (own(), canvas.pan(0, step)),
        ArrowDown: () => (own(), canvas.pan(0, -step)),
        "+": tools.in!,
        "=": tools.in!,
        "-": tools.out!,
        "0": () => go("whole"),
      };
      const does = !e.ctrlKey && !e.metaKey && !e.altKey && keys[e.key];
      if (!does) return;
      e.preventDefault();
      does();
    });
    document.addEventListener("keydown", (e) => {
      if (e.key !== "Escape") return;
      // the card first, then the screen, then the wheel
      if (cards.of()) return;
      if (full()) fill(false);
      else open(false);
    }, true);

    // ---- the names beside the tree
    const nodeOf = new Map(guide.named);
    const pointed = (e: Event) => {
      const ref = (e.target as Element).closest?.<HTMLElement>('[data-ref^="passive:"]')?.dataset.ref!.slice("passive:".length);
      const id = ref === undefined ? null : (nodeOf.get(ref) ?? null);
      if (id === marked) return;
      marked = id;
      canvas.draw();
    };
    for (const on of ["pointerover", "focusin"] as const) document.addEventListener(on, pointed);

    // ---- its size
    const sized = () => canvas.resize(element.clientWidth, element.clientHeight, Math.min(3, devicePixelRatio || 1));
    const start = () => canvas.setView(canvas.viewOf(boxes.part()));
    new ResizeObserver(() => {
      const before = canvas.size.width;
      if (!element.clientWidth) return;
      sized();
      if (!before) start();
      else if (view) canvas.setView(canvas.viewOf(boxes[view]()));
    }).observe(element);
    sized();
    light();
    if (element.clientWidth) start();
    const live: LiveTree = { canvas, images, view: go };
    Object.assign(root!, { live });
    void images.all().then(() => root!.classList.add("drawn"));
    setTimeout(() => root!.classList.add("drawn"), 1500);
    return live;
  }
}
