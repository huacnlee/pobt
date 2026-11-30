/** How far a trackpad's two-finger scroll goes for a level of the zoom (1.2×), as in the classic tree. */
export const PIXELS_PER_LEVEL = 90;

/** What a wheel event does to the tree: it zooms, a mouse wheel (lines) 1.15× a notch and a trackpad's two-finger
 * scroll (pixels) smoothly, 1.2× per {@link PIXELS_PER_LEVEL}, whatever keys are held; dragging pans, so the
 * horizontal delta is ignored. */
export function wheelAction(e: { deltaMode?: string; delta: { x?: number; y: number } }): { zoom: number } {
  return {
    zoom: e.deltaMode === "lines" ? Math.pow(1.15, -e.delta.y) : Math.pow(1.2, -e.delta.y / PIXELS_PER_LEVEL),
  };
}
