// Where a passive is on the tree, for its hover card: a close-up round it (the passives near it, the build's allocated
// ones and their connections lit, the passive ringed) and the whole tree small at a corner with the close-up's frame
// on it, so both what is near it and where on the tree it is read at a glance.
// Only the build's own ascendancy is drawn (PoE1 places every class's round the tree's edge). The tree's geometry is
// the Tree page's (tree.geometry, kept per tree version), the allocated passives tree.read's, read once per build
// revision for every card.
import { Canvas, type CanvasRenderingContext2D, resource, token, View } from "nsh";
import { buildModel, loadGeometry, type Extra, type AscShift, type TreeModel } from "./pages/tree/model";
import { build, pob } from "./session";

type TreeRead = { key: string; alloc: number[]; granted: number[]; extra: Extra; ascShift?: AscShift | null; ascendancy: string; ascendancyName: string };

/** The tree as the build has it: its model and allocated passives, read once per build revision. */
let kept: { revision: number; value: Promise<{ model: TreeModel; alloc: Set<number>; asc: Set<string> }> } | undefined;
function treeOfBuild() {
  const revision = build.revision();
  if (!kept || kept.revision !== revision) {
    const value = (async () => {
      const state = await pob<TreeRead>("tree.read");
      const geometry = await loadGeometry(state.key);
      return {
        model: buildModel(geometry, state.extra, state.ascShift),
        alloc: new Set([...state.alloc, ...(state.granted ?? [])]),
        asc: new Set([state.ascendancy, state.ascendancyName].filter(Boolean)),
      };
    })();
    value.catch(() => {
      if (kept?.value === value) kept = undefined;
    });
    kept = { revision, value };
  }
  return kept.value;
}

/** Tree units across the close-up: a passive's cluster and the paths round it. */
const SPAN = 2600;
/** The whole tree's square at the corner, in points. */
const INSET = 64;

/** Passive `id` close up, with the whole tree small at the corner, `height` points tall (as wide as its card). */
export function MiniTree(props: { id: number; height?: number }) {
  const tree = resource(
    () => `${build.revision()}:${props.id}`,
    () => treeOfBuild(),
  );
  const draw = (cx: CanvasRenderingContext2D, size: { width: number; height: number }) => {
    const t = tree();
    if (!t) return;
    const { model, alloc, asc } = t;
    const target = model.byId.get(props.id);
    if (!target) return;
    const shown = (ascendancy?: string) => !ascendancy || asc.has(ascendancy);
    const faint = token("muted-foreground");
    const lit = token("primary");
    const mark = token("foreground");

    // the close-up: SPAN tree units across, the passive at its centre
    const scale = size.width / SPAN;
    const X = (x: number) => size.width / 2 + (x - target.x) * scale;
    const Y = (y: number) => size.height / 2 + (y - target.y) * scale;
    const reach = SPAN; // what is near enough to be drawn
    const near = (x: number, y: number) => Math.abs(x - target.x) < reach && Math.abs(y - target.y) < reach;
    cx.save();
    cx.beginPath();
    cx.rect(0, 0, size.width, size.height);
    cx.clip();
    for (const pass of [false, true]) {
      cx.beginPath();
      for (const e of model.edges) {
        if (!shown(e.ascendancy)) continue;
        if ((alloc.has(e.a) && alloc.has(e.b)) !== pass) continue;
        if (e.arc) {
          if (!near(e.cx, e.cy) && Math.abs(e.cx - target.x) > reach + e.r) continue;
          cx.moveTo(X(e.cx + e.r * Math.cos(e.a0)), Y(e.cy + e.r * Math.sin(e.a0)));
          cx.arc(X(e.cx), Y(e.cy), e.r * scale, e.a0, e.a0 + e.sweep, e.sweep < 0);
        } else {
          if (!near(e.x1, e.y1) && !near(e.x2, e.y2)) continue;
          cx.moveTo(X(e.x1), Y(e.y1));
          cx.lineTo(X(e.x2), Y(e.y2));
        }
      }
      cx.strokeStyle = pass ? lit : faint;
      cx.globalAlpha = pass ? 0.9 : 0.35;
      cx.lineWidth = pass ? 2.5 : 1.2;
      cx.stroke();
    }
    // passives: allocated filled, the others rings, each as big as the tree draws it
    for (const n of model.nodes) {
      if (!shown(n.ascendancy) || n.kind === "mastery" || n.kind === "classStart" || !near(n.x, n.y)) continue;
      const r = Math.max(2.5, n.r * scale * 0.55);
      cx.beginPath();
      cx.arc(X(n.x), Y(n.y), r, 0, Math.PI * 2);
      if (alloc.has(n.id)) {
        cx.globalAlpha = 1;
        cx.fillStyle = lit;
        cx.fill();
      } else {
        cx.globalAlpha = 0.55;
        cx.fillStyle = token("background");
        cx.fill();
        cx.strokeStyle = faint;
        cx.lineWidth = 1;
        cx.stroke();
      }
    }
    // the passive: a ring round it, and a soft halo
    const px = X(target.x);
    const py = Y(target.y);
    const tr = Math.max(5, target.r * scale * 0.55);
    cx.globalAlpha = 0.18;
    cx.fillStyle = mark;
    cx.beginPath();
    cx.arc(px, py, tr + 12, 0, Math.PI * 2);
    cx.fill();
    cx.globalAlpha = 1;
    cx.strokeStyle = mark;
    cx.lineWidth = 2;
    cx.beginPath();
    cx.arc(px, py, tr + 5, 0, Math.PI * 2);
    cx.stroke();
    cx.restore();

    // the whole tree small at the corner, where the close-up is on it
    let x0 = Infinity, y0 = Infinity, x1 = -Infinity, y1 = -Infinity;
    for (const n of model.nodes) {
      if (n.ascendancy) continue;
      x0 = Math.min(x0, n.x); y0 = Math.min(y0, n.y); x1 = Math.max(x1, n.x); y1 = Math.max(y1, n.y);
    }
    const box = INSET;
    const bx = size.width - box - 6;
    const by = size.height - box - 6;
    const k = (box - 8) / Math.max(x1 - x0, y1 - y0, 1);
    const ix = (x: number) => bx + 4 + (box - 8 - (x1 - x0) * k) / 2 + (x - x0) * k;
    const iy = (y: number) => by + 4 + (box - 8 - (y1 - y0) * k) / 2 + (y - y0) * k;
    cx.globalAlpha = 0.85;
    cx.fillStyle = token("background");
    cx.fillRect(bx, by, box, box);
    cx.globalAlpha = 0.5;
    cx.strokeStyle = faint;
    cx.lineWidth = 1;
    cx.strokeRect(bx, by, box, box);
    cx.globalAlpha = 0.9;
    cx.fillStyle = lit;
    for (const n of model.nodes) {
      if (n.ascendancy || !alloc.has(n.id)) continue;
      cx.fillRect(ix(n.x) - 0.5, iy(n.y) - 0.5, 1, 1);
    }
    if (!target.ascendancy) {
      const w = (size.width / scale) * k;
      const h = (size.height / scale) * k;
      cx.globalAlpha = 1;
      cx.strokeStyle = mark;
      cx.lineWidth = 1;
      cx.strokeRect(ix(target.x) - w / 2, iy(target.y) - h / 2, w, h);
    }
    cx.globalAlpha = 1;
  };
  return (
    <View class="w-full" style={{ height: props.height ?? 180 }}>
      <Canvas class="absolute inset-0" accessibilityElementsHidden draw={draw} />
    </View>
  );
}
