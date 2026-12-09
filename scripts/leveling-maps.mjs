// poenavi's pictures of an area's layouts (maps/<PoE1|PoE2>/…: a game's map drawn on a dark ground, the way through
// it drawn over in a bright colour, the exits and the waypoint marked) made SVG paths, for the Leveling tab to draw
// in a few KB each instead of the pictures' 100 MB: the ground dropped; the map one path in its colour; each bright
// colour (the way, the marks) a path of its own; the words written on some (in Japanese) dropped.
//   bun scripts/leveling-maps.mjs <picture> [<out.svg>]   one picture, to see what it makes
// scripts/leveling-guides.mjs (`merge`) makes all of them, as src/leveling/data/maps-<game>.json.
import { readFileSync, writeFileSync } from "fs";

/** The width a picture is brought to before it is traced: its paths' units. */
const WIDTH = 400;

async function decode(path) {
  const bytes = readFileSync(path);
  if (/\.png$/i.test(path)) {
    const { PNG } = await import("pngjs");
    const png = PNG.sync.read(bytes);
    return { width: png.width, height: png.height, data: png.data };
  }
  const jpeg = await import("jpeg-js");
  const img = jpeg.decode(bytes, { useTArray: true, formatAsRGBA: true });
  return { width: img.width, height: img.height, data: img.data };
}

function hsl(r, g, b) {
  r /= 255; g /= 255; b /= 255;
  const max = Math.max(r, g, b), min = Math.min(r, g, b);
  const l = (max + min) / 2;
  const d = max - min;
  const s = d === 0 ? 0 : d / (1 - Math.abs(2 * l - 1));
  let hue = 0;
  if (d) hue = max === r ? ((g - b) / d) % 6 : max === g ? (b - r) / d + 2 : (r - g) / d + 4;
  return [(hue * 60 + 360) % 360, s, l];
}
const dist = (a, b) => Math.hypot(a[0] - b[0], a[1] - b[1], a[2] - b[2]);
const hueGap = (a, b) => Math.min(Math.abs(a - b), 360 - Math.abs(a - b));
const hex = (c) => `#${c.map((v) => Math.round(v).toString(16).padStart(2, "0")).join("")}`;

/** The rings around the pixels of `mask` (w × h, 1 inside), along the pixels' edges, inside on their left. */
export function rings(mask, w, h) {
  const inside = (x, y) => x >= 0 && y >= 0 && x < w && y < h && mask[y * w + x] === 1;
  // each edge from a corner (x, y) to the next, by its start corner
  const out = new Map();
  const add = (x0, y0, x1, y1) => {
    const k = y0 * (w + 1) + x0;
    (out.get(k) ?? out.set(k, []).get(k)).push([x1, y1]);
  };
  for (let y = 0; y < h; y++)
    for (let x = 0; x < w; x++) {
      if (!inside(x, y)) continue;
      if (!inside(x, y - 1)) add(x, y, x + 1, y);
      if (!inside(x + 1, y)) add(x + 1, y, x + 1, y + 1);
      if (!inside(x, y + 1)) add(x + 1, y + 1, x, y + 1);
      if (!inside(x - 1, y)) add(x, y + 1, x, y);
    }
  const loops = [];
  for (const [start, list] of out) {
    while (list.length) {
      const sx = start % (w + 1), sy = Math.floor(start / (w + 1));
      const loop = [[sx, sy]];
      let [x, y] = list.pop();
      let guard = 0;
      while ((x !== sx || y !== sy) && guard++ < 1e6) {
        loop.push([x, y]);
        const next = out.get(y * (w + 1) + x);
        if (!next?.length) break;
        [x, y] = next.pop();
      }
      if (loop.length > 2) loops.push(loop);
    }
  }
  return loops;
}

/** A ring with fewer points, none more than `eps` off it (Ramer–Douglas–Peucker). */
function simplify(points, eps) {
  if (points.length < 4) return points;
  const keep = new Uint8Array(points.length);
  keep[0] = keep[points.length - 1] = 1;
  const stack = [[0, points.length - 1]];
  while (stack.length) {
    const [a, b] = stack.pop();
    const [ax, ay] = points[a], [bx, by] = points[b];
    const len = Math.hypot(bx - ax, by - ay) || 1;
    let far = -1, at = -1;
    for (let i = a + 1; i < b; i++) {
      const d = Math.abs((bx - ax) * (ay - points[i][1]) - (ax - points[i][0]) * (by - ay)) / len;
      if (d > far) (far = d), (at = i);
    }
    if (far > eps) keep[at] = 1, stack.push([a, at], [at, b]);
  }
  return points.filter((_, i) => keep[i]);
}

const area = (ring) => {
  let s = 0;
  for (let i = 0; i < ring.length; i++) {
    const [x0, y0] = ring[i], [x1, y1] = ring[(i + 1) % ring.length];
    s += x0 * y1 - x1 * y0;
  }
  return Math.abs(s) / 2;
};

/** SVG path data of `mask`'s rings, those smaller than `least` dropped. */
function pathOf(mask, w, h, least) {
  const parts = [];
  for (const loop of rings(mask, w, h)) {
    // a ring is simplified as two halves, from its first point to the one farthest from it and back: as a whole its
    // ends are the same point, which would keep nothing
    let far = 0;
    for (let i = 1; i < loop.length; i++) if (Math.hypot(loop[i][0] - loop[0][0], loop[i][1] - loop[0][1]) > Math.hypot(loop[far][0] - loop[0][0], loop[far][1] - loop[0][1])) far = i;
    const ring = [...simplify(loop.slice(0, far + 1), 0.9).slice(0, -1), ...simplify([...loop.slice(far), loop[0]], 0.9).slice(0, -1)];
    if (ring.length < 3 || area(ring) < least) continue;
    parts.push(`M${ring.map(([x, y]) => `${x} ${y}`).join("L")}Z`);
  }
  return parts.join("");
}

/** Pixels of `mask` in a group of fewer than `least` cleared: specks. */
export function despeckle(mask, w, h, least) {
  const seen = new Uint8Array(w * h);
  for (let i = 0; i < w * h; i++) {
    if (!mask[i] || seen[i]) continue;
    const group = [i];
    seen[i] = 1;
    for (let k = 0; k < group.length; k++) {
      const p = group[k], x = p % w, y = (p - x) / w;
      for (const [dx, dy] of [[1, 0], [-1, 0], [0, 1], [0, -1]]) {
        const nx = x + dx, ny = y + dy, q = ny * w + nx;
        if (nx >= 0 && ny >= 0 && nx < w && ny < h && mask[q] && !seen[q]) (seen[q] = 1), group.push(q);
      }
    }
    if (group.length < least) for (const p of group) mask[p] = 0;
  }
}

/** A picture of a layout as `{ w, h, layers: [{ c, d }] }`: the map first, then each bright colour over it. Each pixel
 * is told apart in the picture as it is (a way drawn two pixels wide would be lost in the averages of a smaller one),
 * then the masks brought to `WIDTH`: a cell is the map when much of it is, a bright colour when some of it is. */
export async function vectorize(path) {
  const img = await decode(path);
  const W = img.width, H = img.height;
  const at = (i) => [img.data[i * 4], img.data[i * 4 + 1], img.data[i * 4 + 2]];
  // the ground: the colour along the picture's edges
  const edge = [];
  for (let x = 0; x < W; x += 2) edge.push(at(x), at((H - 1) * W + x));
  for (let y = 0; y < H; y += 2) edge.push(at(y * W), at(y * W + W - 1));
  const ground = [0, 1, 2].map((c) => edge.map((e) => e[c]).sort((a, b) => a - b)[edge.length >> 1]);
  // what each pixel is: 0 the ground, 1 the map, 2 words (white, light grey), 3+ a bright colour
  const BUCKETS = ["pink", "orange", "yellow", "green", "blue", "purple"];
  const bucketOf = (hue) => (hue < 20 || hue >= 330 ? 0 : hue < 48 ? 1 : hue < 75 ? 2 : hue < 165 ? 3 : hue < 260 ? 4 : 5);
  const counts = new Map();
  for (let i = 0; i < W * H; i += 3) {
    const c = at(i);
    const [, s, l] = hsl(...c);
    if (dist(c, ground) < 14 || (s < 0.1 && l > 0.6)) continue;
    const k = c.map((v) => v >> 4).join(",");
    counts.set(k, (counts.get(k) ?? 0) + 1);
  }
  const top = [...counts].sort((a, b) => b[1] - a[1])[0]?.[0].split(",").map((v) => Number(v) * 16 + 8) ?? [60, 70, 90];
  const [mapHue, mapSat] = hsl(...top);
  const kind = new Uint8Array(W * H);
  const sums = BUCKETS.map(() => [0, 0, 0, 0]);
  for (let i = 0; i < W * H; i++) {
    const c = at(i);
    if (dist(c, ground) < 14) continue;
    const [hue, s, l] = hsl(...c);
    if (s < 0.1 && l > 0.6) kind[i] = 2;
    // a bright colour: on a grey map, any saturated one; on a coloured map, one of another hue, even a pale one (a way
    // drawn in khaki over a cyan map)
    else if (mapSat < 0.25 ? s > 0.38 && l > 0.3 : l > 0.3 && ((s > 0.38 && hueGap(hue, mapHue) > 32) || (s > 0.12 && hueGap(hue, mapHue) > 60))) {
      const b = bucketOf(hue);
      kind[i] = 3 + b;
      const sum = sums[b];
      sum[0] += c[0]; sum[1] += c[1]; sum[2] += c[2]; sum[3]++;
    } else kind[i] = 1;
  }
  // the masks brought to WIDTH
  const scale = W / WIDTH;
  const w = WIDTH, h = Math.max(1, Math.round(H / scale));
  const mapMask = new Uint8Array(w * h);
  const bright = BUCKETS.map(() => new Uint8Array(w * h));
  for (let y = 0; y < h; y++)
    for (let x = 0; x < w; x++) {
      const tally = new Uint32Array(3 + BUCKETS.length);
      let n = 0;
      for (let yy = Math.floor(y * scale); yy < Math.min(H, Math.floor((y + 1) * scale) || 1); yy++)
        for (let xx = Math.floor(x * scale); xx < Math.min(W, Math.floor((x + 1) * scale) || 1); xx++) tally[kind[yy * W + xx]]++, n++;
      if (!n) continue;
      const marks = tally.slice(3).reduce((a, b) => a + b, 0);
      // under a mark the map goes on
      if ((tally[1] + marks) / n >= 0.4) mapMask[y * w + x] = 1;
      tally.slice(3).forEach((t, b) => t / n >= 0.15 && (bright[b][y * w + x] = 1));
    }
  // the map: its pieces as big as a hundredth of the biggest (words written beside it are smaller ones)
  despeckle(mapMask, w, h, Math.max(12, largest(mapMask, w, h) / 100));
  const layers = [{ c: hex(top), d: pathOf(mapMask, w, h, 6) }];
  bright.forEach((mask, b) => {
    despeckle(mask, w, h, 3);
    const s = sums[b];
    const d = pathOf(mask, w, h, 2);
    if (d && s[3] >= 12) layers.push({ c: hex([s[0] / s[3], s[1] / s[3], s[2] / s[3]]), d });
  });
  return { w, h, layers };
}

/** The pixels of the biggest group of `mask`'s. */
function largest(mask, w, h) {
  const copy = Uint8Array.from(mask);
  let best = 0;
  const seen = new Uint8Array(w * h);
  for (let i = 0; i < w * h; i++) {
    if (!copy[i] || seen[i]) continue;
    let size = 0;
    const stack = [i];
    seen[i] = 1;
    while (stack.length) {
      const p = stack.pop();
      size++;
      const x = p % w, y = (p - x) / w;
      for (const [dx, dy] of [[1, 0], [-1, 0], [0, 1], [0, -1]]) {
        const nx = x + dx, ny = y + dy, q = ny * w + nx;
        if (nx >= 0 && ny >= 0 && nx < w && ny < h && copy[q] && !seen[q]) (seen[q] = 1), stack.push(q);
      }
    }
    best = Math.max(best, size);
  }
  return best;
}

/** A layout as an SVG document. */
export const svgOf = (m) =>
  `<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 ${m.w} ${m.h}"><rect width="${m.w}" height="${m.h}" fill="#141826"/>${m.layers
    .map((l) => `<path fill="${l.c}" fill-rule="evenodd" d="${l.d}"/>`)
    .join("")}</svg>`;

if (import.meta.main) {
  const [picture, out] = process.argv.slice(2);
  const m = await vectorize(picture);
  const svg = svgOf(m);
  if (out) writeFileSync(out, svg);
  console.log(`${m.layers.length} layers, ${svg.length} bytes`);
}
