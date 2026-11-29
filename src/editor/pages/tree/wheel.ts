/** What a wheel event does to the tree: it zooms, a mouse wheel (lines) by notches and a trackpad's two-finger scroll
 * (pixels) smoothly, whatever keys are held; dragging pans, so the horizontal delta is ignored. */
export function wheelAction(e: { deltaMode?: string; delta: { y: number } }): { zoom: number } {
  return { zoom: e.deltaMode === "lines" ? Math.pow(1.15, -e.delta.y) : Math.exp(-e.delta.y * 0.01) };
}
