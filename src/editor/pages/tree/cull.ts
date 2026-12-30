// What of a tree's art is within a part of it, for the canvases that draw only that part and move the drawing: the
// website's (website/src/scripts/tree-canvas.ts) and the editor's in a browser (TreeView.tsx). No NSH here.
import { artNodes, type AscShift, type PlacedNode, type TreeModel } from "./layout";
import { type Art, type Connector, type NodeSprites, spriteExtent } from "./paint";

export type Box = { x0: number; y0: number; x1: number; y1: number };
export type BoxedNode = Box & { n: PlacedNode; s: NodeSprites };
type Group = Art["data"]["groups"][number];
/** Each thing painted, with the box its art is within, in tree units. */
export type Boxed = { nodes: BoxedNode[]; connectors: (Box & { c: Connector })[]; groups: (Box & { g: Group })[] };

export const meets = (a: Box, b: Box): boolean => a.x0 < b.x1 && a.x1 > b.x0 && a.y0 < b.y1 && a.y1 > b.y0;

/** The boxes of all of the tree `model`; `shift`: the ascendancy drawn elsewhere than its art lies; `over`: how far from
 * its socket the art of a jewel reaches, where jewels are drawn. */
export function boxed(art: Art, model: TreeModel, shift: AscShift | undefined, over = 0): Boxed {
  const { data } = art;
  const nodes = artNodes(model, art).map(({ n, s }) => {
    let r = n.kind === "jewel" ? over : 0;
    for (const sprite of [s.baseOn, s.baseOff, s.frameOn, s.frameOff, s.effect]) {
      const e = sprite ? spriteExtent(art, Math.abs(sprite)) : undefined;
      if (e) r = Math.max(r, e.hw, e.hh);
    }
    return { n, s, x0: n.x - r, y0: n.y - r, x1: n.x + r, y1: n.y + r };
  });
  const moved = (asc: string | undefined) => (shift && asc === shift.id ? shift : { dx: 0, dy: 0 });
  const connectors = data.connectors.map((c) => {
    const { dx, dy } = moved(model.byId.get(c[0]!)?.ascendancy);
    const box = { x0: Infinity, y0: Infinity, x1: -Infinity, y1: -Infinity };
    for (const at of c[2] === 0 || c.length < 17 ? [3] : [3, 10]) {
      const [ox, oy, ux, uy, vx, vy, t] = c.slice(at, at + 7) as [number, number, number, number, number, number, number];
      const k = c[2] === 0 ? Math.max(1, t) : 1;
      for (const [x, y] of [[0, 0], [ux * k, uy * k], [vx, vy], [ux * k + vx, uy * k + vy]] as const) {
        box.x0 = Math.min(box.x0, ox + x + dx);
        box.x1 = Math.max(box.x1, ox + x + dx);
        box.y0 = Math.min(box.y0, oy + y + dy);
        box.y1 = Math.max(box.y1, oy + y + dy);
      }
    }
    return { ...box, c };
  });
  const groups = data.groups.map((g) => {
    const { dx, dy } = moved(art.groupAsc(g));
    const { hw, hh } = spriteExtent(art, g[2]) ?? { hw: 0, hh: 0 };
    // a half's top is as tall again above its centre
    return { g, x0: g[0] + dx - hw, y0: g[1] + dy - hh * 2, x1: g[0] + dx + hw, y1: g[1] + dy + hh * 2 };
  });
  return { nodes, connectors, groups };
}

/** What of `all` is within `box`: the nodes, and the art's data with only its connectors and groups. */
export function within(all: Boxed, data: Art["data"], box: Box): { nodes: BoxedNode[]; data: Art["data"] } {
  return {
    nodes: all.nodes.filter((n) => meets(n, box)),
    data: { ...data, connectors: all.connectors.filter((l) => meets(l, box)).map((l) => l.c), groups: all.groups.filter((g) => meets(g, box)).map((g) => g.g) },
  };
}
