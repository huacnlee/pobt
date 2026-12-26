// The pictures of the passive tree: this chapter's part or the whole, and once pressed, the wheel to zoom and dragging to
// move, until the pointer goes elsewhere. Before that the wheel scrolls the page, as over any picture.
import { all } from "./bar";

const MOST = 5;

export function startTrees() {
  for (const view of all<HTMLElement>(".view")) {
    const frame = view.querySelector<HTMLElement>(".stage-view");
    if (!frame) continue;
    const pan = view.querySelector<HTMLElement>(".pan")!;
    let [x, y, zoom] = [0, 0, 1];
    const place = () => {
      const { clientWidth: w, clientHeight: h } = frame;
      x = Math.min(0, Math.max(w - w * zoom, x));
      y = Math.min(0, Math.max(h - h * zoom, y));
      pan.style.transform = zoom === 1 ? "" : `translate(${x}px, ${y}px) scale(${zoom})`;
      pan.style.setProperty("--zoom", String(zoom));
      if (zoom > 1 && (devicePixelRatio > 1 || zoom > 1.5)) for (const i of all<HTMLImageElement>("img", pan)) i.sizes = "1600px";
    };
    /** Zooms by `by` with the point (`cx`, `cy`) of the frame staying where it is. */
    const zoomTo = (by: number, cx = frame.clientWidth / 2, cy = frame.clientHeight / 2) => {
      const next = Math.min(MOST, Math.max(1, zoom * by));
      x = cx - ((cx - x) * next) / zoom;
      y = cy - ((cy - y) * next) / zoom;
      zoom = next;
      place();
    };
    const open = (on: boolean) => view.classList.toggle("open", on);
    for (const b of all<HTMLButtonElement>("[data-zoom]", view))
      b.addEventListener("click", () => {
        open(true);
        zoomTo(b.dataset.zoom === "in" ? 1.6 : 1 / 1.6);
      });
    const kinds = all<HTMLButtonElement>("[data-show]", view);
    for (const b of kinds)
      b.addEventListener("click", () => {
        for (const k of kinds) k.setAttribute("aria-pressed", String(k === b));
        for (const s of all<HTMLElement>(".sheet-of", view)) s.hidden = s.dataset.kind !== b.dataset.show;
        [x, y, zoom] = [0, 0, 1];
        place();
      });

    const held = new Map<number, { x: number; y: number }>();
    let moved = false;
    frame.addEventListener("pointerdown", (e) => {
      moved = false;
      if (!view.classList.contains("open")) return;
      held.set(e.pointerId, { x: e.clientX, y: e.clientY });
    });
    frame.addEventListener("pointermove", (e) => {
      const was = held.get(e.pointerId);
      if (!was) return;
      const far = Math.hypot(e.clientX - was.x, e.clientY - was.y);
      if (!moved && far < 4) return;
      if (!moved) frame.setPointerCapture(e.pointerId);
      moved = true;
      const other = [...held].find(([id]) => id !== e.pointerId)?.[1];
      if (other) {
        const at = frame.getBoundingClientRect();
        zoomTo(Math.hypot(e.clientX - other.x, e.clientY - other.y) / Math.max(1, Math.hypot(was.x - other.x, was.y - other.y)), other.x - at.left, other.y - at.top);
      } else {
        x += e.clientX - was.x;
        y += e.clientY - was.y;
        place();
      }
      held.set(e.pointerId, { x: e.clientX, y: e.clientY });
    });
    for (const end of ["pointerup", "pointercancel"] as const) frame.addEventListener(end, (e) => held.delete(e.pointerId));
    frame.addEventListener(
      "click",
      (e) => {
        // the end of a drag is no press of the name under it
        if (moved) e.stopPropagation();
        else if (!(e.target as Element).closest(".spot")) {
          const first = !view.classList.contains("open");
          open(true);
          const at = frame.getBoundingClientRect();
          if (first) zoomTo(1.8, e.clientX - at.left, e.clientY - at.top);
        }
      },
      true,
    );
    frame.addEventListener(
      "wheel",
      (e) => {
        if (!view.classList.contains("open")) return;
        e.preventDefault();
        const at = frame.getBoundingClientRect();
        zoomTo(Math.exp(-e.deltaY / 400), e.clientX - at.left, e.clientY - at.top);
      },
      { passive: false },
    );
    document.addEventListener("pointerdown", (e) => view.contains(e.target as Element) || open(false));
    view.addEventListener("pointerleave", (e) => e.pointerType === "mouse" && !held.size && open(false));
  }
}
