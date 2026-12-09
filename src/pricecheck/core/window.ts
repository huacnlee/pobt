// Where the price check's window opens and when it closes by itself, Awakened PoE Trade's way (MIT). It opens over the
// game, the game's height, beside the game's panel the item was in: the stash's on the left, the inventory's on the
// right, each 986/1600 of the game's height wide; it is a fifth of the game wide, as wide as the gap between the panels
// at most. It closes when the pointer moves away from where the item was checked (40 points) without the hotkey's
// modifier held; held, the pointer may go into it, which then takes the keyboard; left again, it closes. No NSH in it.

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

/** How far the pointer may move from the item checked before the window closes, in points (2.5 rem). */
export const CLOSE_DISTANCE = 40;

/** The narrowest the window opens, in points. */
const MIN_WIDTH = 360;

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

/** What the window does as the pointer is at `pointer` (points), the modifier of the hotkey `held` or not, the item
 * checked at `from`, the window at `bounds` and `focused` or not: closes, takes the keyboard, or stays. */
export function follow(from: Point, pointer: Point, held: boolean, bounds: Rect, focused: boolean): "close" | "focus" | "stay" {
  const within = inside(pointer, bounds);
  if (!focused && !held) return !within && Math.hypot(pointer.x - from.x, pointer.y - from.y) > CLOSE_DISTANCE ? "close" : "stay";
  if (within) return focused ? "stay" : "focus";
  return focused ? "close" : "stay";
}
