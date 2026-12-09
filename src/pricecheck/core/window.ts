// Where the price check's window opens and when it closes by itself, Awakened PoE Trade's way (MIT). It opens over the
// game, the game's height, beside the game's panel the item was in: the stash's on the left, the inventory's on the
// right, each 986/1600 of the game's height wide; it is a fifth of the game wide, as wide as the gap between the panels
// at most. It stays while the pointer goes about, in it or out of it, and closes when a mouse button is pressed out
// of it (a click in the game). No NSH in it.

export interface Point {
  x: number;
  y: number;
}

export interface Rect extends Point {
  width: number;
  height: number;
}

/** A display as the desktop says it: its bounds in points, and its pixels to a point. */
export interface ScreenDisplay {
  bounds: Rect;
  scaleFactor: number;
}

/** The narrowest the window opens, in points. */
const MIN_WIDTH = 400;

/** The width of the game's stash or inventory panel, for a game `height` high. */
export const panelWidth = (height: number) => (height * 986) / 1600;

/** The display a point in the screen's pixels is on (the first when it is on none). */
function displayOf(p: Point, displays: ScreenDisplay[]): ScreenDisplay | undefined {
  return (
    displays.find((d) => {
      const s = d.scaleFactor;
      return p.x >= d.bounds.x * s && p.x < (d.bounds.x + d.bounds.width) * s && p.y >= d.bounds.y * s && p.y < (d.bounds.y + d.bounds.height) * s;
    }) ?? displays[0]
  );
}

/** A point in the screen's pixels in points, by the display it is on. */
export function toPoints(p: Point, displays: ScreenDisplay[]): Point {
  const s = displayOf(p, displays)?.scaleFactor || 1;
  return { x: p.x / s, y: p.y / s };
}

/** A rectangle in the screen's pixels in points, by the display its top left corner is on. */
export function rectToPoints(r: Rect, displays: ScreenDisplay[]): Rect {
  const s = displayOf(r, displays)?.scaleFactor || 1;
  return { x: r.x / s, y: r.y / s, width: r.width / s, height: r.height / s };
}

/** Where the window opens over `game` (in points) for an item checked at `pointer`: beside the panel on the item's
 * side, the game's height. */
export function placement(game: Rect, pointer: Point): Rect {
  const panel = panelWidth(game.height);
  const gap = game.width - 2 * panel;
  const width = Math.round(Math.max(MIN_WIDTH, Math.min(game.width / 5, Math.max(gap, MIN_WIDTH))));
  const right = pointer.x > game.x + game.width / 2;
  const x = right ? game.x + game.width - panel - width : game.x + panel;
  return { x: Math.round(Math.max(game.x, Math.min(x, game.x + game.width - width))), y: Math.round(game.y), width, height: Math.round(game.height) };
}

const inside = (p: Point, r: Rect) => p.x > r.x && p.x < r.x + r.width && p.y > r.y && p.y < r.y + r.height;

/** What the window does as the pointer is at `pointer` (points), a mouse button `pressed` or not, the window at
 * `bounds`: a press out of it (in the game, elsewhere) closes it; the pointer going about does nothing. */
export function follow(pointer: Point, pressed: boolean, bounds: Rect): "close" | "stay" {
  return pressed && !inside(pointer, bounds) ? "close" : "stay";
}
