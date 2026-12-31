// The passive tree drawn from Path of Building's own art, in its order (PassiveTreeView:Draw, DrawAsset, renderConnector):
// the editor's tree (TreeView.tsx) and the build guides' on the website (website/src/scripts/tree.ts) draw with it. It
// only needs a 2D canvas: no NSH and no Path of Building running.
import type { Detail } from "./detail";

/** What it draws on, of a 2D canvas: NSH's, or a browser's given images by their address. */
export interface Paint {
  /** Only set, with a number. */
  globalAlpha: unknown;
  save(): void;
  restore(): void;
  translate(x: number, y: number): void;
  scale(x: number, y: number): void;
  rotate(angle: number): void;
  transform(a: number, b: number, c: number, d: number, e: number, f: number): void;
  beginPath(): void;
  moveTo(x: number, y: number): void;
  lineTo(x: number, y: number): void;
  closePath(): void;
  clip(): void;
  drawImage(image: string, sx: number, sy: number, sw: number, sh: number, dx: number, dy: number, dw: number, dh: number): void;
  /** Repeats one tile over the whole view, where what is drawn on can. */
  ground?(image: string, sx: number, sy: number, sw: number, sh: number, dx: number, dy: number, dw: number, dh: number): void;
}

/** Two nodes' connection, whichever comes first. */
export const edgeKey = (a: number, b: number) => `${Math.min(a, b)}:${Math.max(a, b)}`;

/** `[image, u0, v0, u1, v1, w, h, dim?]`: the part of image `image` (1-based), as fractions, and its size in POB's art
 * pixels; `dim` 1: drawn at POB's halfGray (an unallocated icon of a tree with no dimmed copy of its icons). */
type Sprite = [number, number, number, number, number, number, number, number?];

type NodeArt = {
  id: number[];
  baseOn: number[];
  basePath: number[];
  baseOff: number[];
  baseHover: number[];
  frameOn: number[];
  framePath: number[];
  frameOff: number[];
  effect: number[];
  under: number[];
};

/** A connector (tree.lua `art`): `[a, b, kind, …Normal quad, …Active quad, set?]` (`set`: PoE2's art set); kind 0 a line (one quad), n an arc of
 * orbit n. A quad is `ox, oy, ux, uy, vx, vy, t`: texture (u, v) lies at origin + u·U + v·V; a line repeats its
 * texture t times along U, an arc shows the kite (origin + U + V, origin + V·t, origin, origin + U·t). */
export type Connector = number[];

export type ArtData = {
  key: string;
  root: string;
  /** `smaller`: the image's copies at a half, a quarter and an eighth of its size (detail.ts), where it has them. */
  images: { path: string; w: number; h: number; absolute?: boolean; smaller?: string[] }[];
  sprites: Sprite[];
  /** DrawAsset's scale of a sprite's size, each side of its centre: PoE2's 1 (1.33, ART_SCALE, when not given). */
  artScale?: number;
  background: number;
  /** `[classId, sprite, x, y, ascendancy?, angle?]`: the class background art, drawn for the build's class. PoE2's
   * say whose: "" always, an ascendancy id only for it, "*" when none of the class's ascendancies is chosen; `angle`
   * turns it (radians) about its centre. */
  classArt: [number, number, number, number, string?, number?][];
  /** `[x, y, sprite, half, ascendancy]` (ascendancy: 1-based index into `asc`, 0 for none). */
  groups: [number, number, number, number, number][];
  asc: { id: string }[];
  nodes: NodeArt;
  connectors: Connector[];
  /** The connector art by kind (0: LineConnector, n: Orbit n; PoE2: set × 10 + kind): `[Normal, Intermediate, Active]`. */
  connArt: [number, number, number][];
  /** Art drawn for what the build holds: socketed jewels (POB's asset names) and the radius rings. */
  named: Record<string, number>;
  /** The radii a hovered socket shows: `[outer, inner, POB colour code]`. */
  radii: [number, number, string][];
};

/** One node's sprites (0: none). `effect` < 0: drawn only while allocated; `under`: drawn under the connectors. */
export type NodeSprites = {
  baseOn: number;
  basePath: number;
  baseOff: number;
  baseHover: number;
  frameOn: number;
  framePath: number;
  frameOff: number;
  effect: number;
  under: boolean;
};

export type Art = {
  data: ArtData;
  urls: string[];
  byNode: Map<number, NodeSprites>;
  /** The connectors between two nodes (edgeKey), for the path a click would take. */
  byPair: Map<string, Connector[]>;
  /** A group's ascendancy id. */
  groupAsc: (g: ArtData["groups"][number]) => string | undefined;
  /** The sprites drawn at halfGray, made by the host (drawn plain where they could not be). */
  dim?: Tinted;
  /** The copy of each image to draw (its full size when not given), and the images drawn so far. */
  detail?: Detail;
  drawn?: Set<number>;
};

/** POB's halfGray (PassiveTreeView), the colour of an unallocated icon. */
export const HALF_GRAY = "#808080";

/** PassiveTreeView:DrawAsset's scale: art pixels to tree units (each side of the centre). */
export const ART_SCALE = 1.33;

export function makeArt(data: ArtData): Art {
  const urls = data.images.map((i) => (i.absolute ? i.path : `${data.root}/${i.path}`));
  const byNode = new Map<number, NodeSprites>();
  const n = data.nodes;
  n.id.forEach((id, i) => {
    byNode.set(id, {
      baseOn: n.baseOn[i]!,
      basePath: n.basePath[i]!,
      baseOff: n.baseOff[i]!,
      baseHover: n.baseHover[i]!,
      frameOn: n.frameOn[i]!,
      framePath: n.framePath[i]!,
      frameOff: n.frameOff[i]!,
      effect: n.effect[i]!,
      under: n.under[i] === 1,
    });
  });
  const byPair = new Map<string, Connector[]>();
  for (const c of data.connectors) {
    const k = edgeKey(c[0]!, c[1]!);
    const list = byPair.get(k);
    if (list) list.push(c);
    else byPair.set(k, [c]);
  }
  return { data, urls, byNode, byPair, groupAsc: (g) => (g[4] ? data.asc[g[4] - 1]?.id : undefined) };
}

/** A sprite's half width and height in tree units. */
export function spriteExtent(art: Art, s: number): { hw: number; hh: number } | undefined {
  const sp = art.data.sprites[s - 1];
  const k = art.data.artScale ?? ART_SCALE;
  return sp ? { hw: sp[5] * k, hh: sp[6] * k } : undefined;
}

/** Draws sprite `s` centred on (`x`, `y`), as DrawAsset does; `half`: the top half as given and the bottom mirrored
 * (DrawAsset's isHalf). Whether it drew. */
export function drawSprite(cx: Paint, art: Art, s: number, x: number, y: number, half = false): boolean {
  const sp = art.data.sprites[s - 1];
  if (!sp) return false;
  if (sp[7] === 1 && !half && drawTinted(cx, art, art.dim, s, HALF_GRAY, x, y)) return true;
  const src = copy(art, s);
  if (!src) return false;
  const { url, sx, sy, sw, sh } = src;
  const k = art.data.artScale ?? ART_SCALE;
  const hw = sp[5] * k;
  const hh = sp[6] * k;
  if (half) {
    cx.drawImage(url, sx, sy, sw, sh, x - hw, y - hh * 2, hw * 2, hh * 2);
    cx.save();
    cx.translate(x, y);
    cx.scale(1, -1);
    cx.drawImage(url, sx, sy, sw, sh, -hw, -hh * 2, hw * 2, hh * 2);
    cx.restore();
  } else {
    cx.drawImage(url, sx, sy, sw, sh, x - hw, y - hh, hw * 2, hh * 2);
  }
  return true;
}

/** Draws sprite `s` `w` × `h` tree units, centred on (`x`, `y`) (PassiveTreeView's DrawImage of a ring). */
export function drawSized(cx: Paint, art: Art, s: number, x: number, y: number, w: number, h: number) {
  const src = copy(art, s);
  if (src) cx.drawImage(src.url, src.sx, src.sy, src.sw, src.sh, x - w / 2, y - h / 2, w, h);
}

/** Sprite `s` in the copy of its image the drawing is made with (`art.detail`). */
function copy(art: Art, s: number) {
  const src = source(art, s);
  if (!src) return undefined;
  const i = art.data.sprites[s - 1]![0] - 1;
  art.drawn?.add(i);
  const times = art.detail?.[i] ?? 0;
  const url = times > 0 ? art.data.images[i]!.smaller?.[times - 1] : undefined;
  if (!url) return src;
  const k = 1 / 2 ** times;
  return { url, sx: src.sx * k, sy: src.sy * k, sw: src.sw * k, sh: src.sh * k };
}

/** Sprite `s` in its image at full size. */
export function source(art: Art, s: number) {
  const sp = art.data.sprites[s - 1];
  const img = sp && art.data.images[sp[0] - 1];
  const url = sp && art.urls[sp[0] - 1];
  if (!sp || !img || !url) return undefined;
  return { url, sx: sp[1] * img.w, sy: sp[2] * img.h, sw: (sp[3] - sp[1]) * img.w, sh: (sp[4] - sp[2]) * img.h };
}

/** Sprites multiplied by a colour, as POB's SetDrawColor tints a node's base art (the node power heat map, the trees
 * compared), by `tintKey`: their part of the pages the host made of them (images::tinted). A canvas could only
 * multiply them in with a composite operation a node, which the Windows canvas chains into an effect a node. */
export type Tinted = Map<string, { url: string; sx: number; sy: number; sw: number; sh: number }>;

/** Sprite `s` multiplied by `colour` ("#rrggbb"). */
export const tintKey = (s: number, colour: string) => `${s}${colour}`;

/** Draws sprite `s` multiplied by `colour` as `drawSprite` draws it, from `tinted`; whether it was there to draw. */
export function drawTinted(cx: Paint, art: Art, tinted: Tinted | undefined, s: number, colour: string, x: number, y: number): boolean {
  const t = tinted?.get(tintKey(s, colour));
  const ext = t && spriteExtent(art, s);
  if (!t || !ext) return false;
  cx.drawImage(t.url, t.sx, t.sy, t.sw, t.sh, x - ext.hw, y - ext.hh, ext.hw * 2, ext.hh * 2);
  return true;
}

export type ConnectorState = 0 | 1 | 2;

/** Draws connector `c` in `state` (0 Normal, 1 Intermediate, 2 Active) as renderConnector does: its art mapped on
 * POB's quad. Whether it drew. */
export function drawConnector(cx: Paint, art: Art, c: Connector, state: ConnectorState): boolean {
  const kind = c[2]!;
  // PoE2's art set follows the quads: one for a line, two for an arc
  const set = c[kind === 0 ? 10 : 17] ?? 0;
  const sprite = art.data.connArt[set * 10 + kind]?.[state];
  const src = sprite ? copy(art, sprite) : undefined;
  if (!src) return false;
  const at = kind > 0 && state === 2 && c.length >= 17 ? 10 : 3;
  const ox = c[at]!;
  const oy = c[at + 1]!;
  const ux = c[at + 2]!;
  const uy = c[at + 3]!;
  const vx = c[at + 4]!;
  const vy = c[at + 5]!;
  const t = c[at + 6]!;
  // texture pixels to tree units (the old host's ImageAffine): the image is drawn at its own pixel size, mapped by
  // the transform, so the renderer samples it as the screen shows it
  const { sw, sh } = src;
  cx.save();
  if (kind === 0) {
    cx.transform(ux / sw, uy / sw, vx / sh, vy / sh, ox, oy);
    // the texture repeats along the line
    for (let k = 0; k < t; k++) {
      const part = Math.min(1, t - k);
      cx.drawImage(src.url, src.sx, src.sy, sw * part, sh, k * sw, 0, sw * part, sh);
    }
  } else {
    if (t < 1) {
      // only the kite of the arc texture
      cx.beginPath();
      cx.moveTo(ox + ux + vx, oy + uy + vy);
      cx.lineTo(ox + vx * t, oy + vy * t);
      cx.lineTo(ox, oy);
      cx.lineTo(ox + ux * t, oy + uy * t);
      cx.closePath();
      cx.clip();
    }
    cx.transform(ux / sw, uy / sw, vx / sh, vy / sh, ox, oy);
    cx.drawImage(src.url, src.sx, src.sy, sw, sh, 0, 0, sw, sh);
  }
  cx.restore();
  return true;
}

/** A tree as it is painted: where its nodes are and which are taken. */
export interface Scene {
  classId: number;
  /** The ascendancies shown in full, by POB's id; the others are faint. */
  own: Set<string>;
  /** What the background covers. */
  bounds: { x0: number; y0: number; x1: number; y1: number };
  nodes: { n: { id: number; x: number; y: number; ascendancy?: string }; s: NodeSprites }[];
  /** A node drawn as taken. */
  on: (id: number) => boolean;
  /** The ascendancy a connector is of; undefined for one not drawn. */
  connector: (c: Connector) => { ascendancy?: string; taken: boolean } | undefined;
  /** Draws something of an ascendancy where it is shown. */
  at?: (ascendancy: string | undefined, draw: () => void) => void;
  /** A node's base art, when not as it is. */
  base?: (id: number, sprite: number, x: number, y: number) => boolean;
  /** Draws under the connectors and the nodes, over the backgrounds. */
  under?: () => void;
  /** Art over a socket: its jewel's. */
  over?: (id: number) => number | undefined;
  /** Only the nodes and connectors, over what is there. */
  bare?: boolean;
}

/** Paints a tree from its background to its nodes, in POB's order. */
export function paintTree(cx: Paint, art: Art, scene: Scene): void {
  const { own, nodes } = scene;
  const at = scene.at ?? ((_: string | undefined, draw: () => void) => draw());
  const base = (n: Scene["nodes"][number]["n"], sprite: number) => {
    if (!scene.base?.(n.id, sprite, n.x, n.y)) drawSprite(cx, art, sprite, n.x, n.y);
  };
  // the alpha is set only where it changes: the whole tree is thousands of operations, recorded at once
  let alpha = 1;
  const setAlpha = (a: number) => {
    if (a !== alpha) cx.globalAlpha = alpha = a;
  };
  if (!scene.bare) {
    // the background, tiled from the tree's origin (bg.width × 1.33 × 2.5 a tile): over the whole view where what is
    // drawn on can repeat it, else over `bounds`
    const bg = art.data.sprites[art.data.background - 1];
    if (bg) {
      const tile = bg[5] * (art.data.artScale ?? ART_SCALE) * 2.5;
      const src = cx.ground && copy(art, art.data.background);
      if (src) cx.ground!(src.url, src.sx, src.sy, src.sw, src.sh, 0, 0, tile, tile);
      else {
        const b = scene.bounds;
        for (let tx = Math.floor(b.x0 / tile) * tile; tx < b.x1; tx += tile) {
          for (let ty = Math.floor(b.y0 / tile) * tile; ty < b.y1; ty += tile) {
            drawSized(cx, art, art.data.background, tx + tile / 2, ty + tile / 2, tile, tile);
          }
        }
      }
    }
    // PoE2: an ascendancy's background in place of its class's ("*"), and the lit ring turned
    const mine = art.data.classArt.filter((a) => a[0] === scene.classId);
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
    for (const g of art.data.groups) {
      if (!spriteExtent(art, g[2])) continue;
      const asc = art.groupAsc(g);
      setAlpha(asc && !own.has(asc) ? 0.5 : 1);
      at(asc, () => drawSprite(cx, art, g[2], g[0], g[1], g[3] === 1));
    }
    setAlpha(1);
  }
  scene.under?.();

  // layer 15: masteries, and effect art
  for (const { n, s } of nodes) {
    const on = scene.on(n.id);
    if (s.effect > 0 || (s.effect < 0 && on)) drawSprite(cx, art, Math.abs(s.effect), n.x, n.y);
    if (s.under) base(n, on ? s.baseOn : s.baseOff);
  }

  // layer 20: connectors, Active between allocated nodes; other ascendancies' greyed (POB tints them 0.75)
  for (const k of art.data.connectors) {
    const c = scene.connector(k);
    if (!c) continue;
    setAlpha(c.ascendancy && !own.has(c.ascendancy) ? 0.75 : 1);
    at(c.ascendancy, () => drawConnector(cx, art, k, c.taken ? 2 : 0));
  }
  setAlpha(1);

  // layer 25: the other nodes (icon, then frame), a socket's frame and its jewel
  for (const { n, s } of nodes) {
    if (s.under) continue;
    const on = scene.on(n.id);
    base(n, on ? s.baseOn : s.baseOff);
    drawSprite(cx, art, on ? s.frameOn : s.frameOff, n.x, n.y);
    const over = scene.over?.(n.id);
    if (over) drawSprite(cx, art, over, n.x, n.y);
  }
}

/** Draws something of the ascendancy `asc` shifted where `shift` shows it, when it is the one shifted (PoE2's build's own,
 * which POB lays out beside the tree). */
export function shiftedFor(cx: Paint, shift: { id: string; dx: number; dy: number } | undefined, asc: string | undefined, draw: () => void): void {
  if (!shift || !asc || asc !== shift.id) {
    draw();
    return;
  }
  cx.save();
  cx.translate(shift.dx, shift.dy);
  draw();
  cx.restore();
}

/** Draws the node under the pointer over the tree: lit, and in its "can allocate" art where it is not allocated. */
export function drawHovered(cx: Paint, art: Art, s: NodeSprites, on: boolean, x: number, y: number): void {
  drawSprite(cx, art, on ? s.baseOn : s.baseHover, x, y);
  drawSprite(cx, art, s.frameOn, x, y);
}
