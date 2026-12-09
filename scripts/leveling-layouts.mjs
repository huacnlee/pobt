// Exile UI's maps of the campaign's areas (Lailloken/Exile-UI, MIT: its act-decoder's pictures, the branches `layouts`
// for Path of Exile 1 and `layouts_2` for Path of Exile 2): each area's layouts as the game's own map draws them, white
// lines on black, with where to go. Made SVG paths for the Leveling tab:
// src/leveling/data/maps-<game>.json, `{ areas: { <id>: [<n of maps>] }, maps: [{ name, w, h, layers: [{ k, c, d }] }] }`.
//
// A picture's name is its area and its place among the area's: "1" … the layouts (or, with "1_1" …, what the start of
// layout 1 looks like, its layouts "1_1" … after it: the start not kept); "x" its notes (words, not kept).
//
//   git clone --depth 1 -b layouts   https://github.com/Lailloken/Exile-UI.git <work>/layouts
//   git clone --depth 1 -b layouts_2 https://github.com/Lailloken/Exile-UI.git <work>/layouts_2
//   bun scripts/leveling-layouts.mjs <work>
//   bun scripts/leveling-layouts.mjs --one <picture> <out.svg>   one picture, to see what it makes
import { readdirSync, readFileSync, writeFileSync } from "fs";
import { join } from "path";

const DATA = new URL("../src/leveling/data/", import.meta.url);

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

/** The rings around the pixels of `mask` (w × h, 1 inside), along the pixels' edges, inside on their left. */
function rings(mask, w, h) {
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

/** The points of a line kept within `eps` of it (Ramer–Douglas–Peucker). */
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

/** What a pixel draws: the map's lines (white), the marks over them by their colour, or nothing (black). */
const KINDS = [
  { k: "line", c: "#d6dbef", is: (h, s, l) => l > 0.5 && s < 0.35 },
  { k: "clue", c: "#4ade80", is: (h, s, l) => h >= 85 && h <= 165 && s > 0.35 && l > 0.25 },
  { k: "waypoint", c: "#7cb4f0", is: (h, s, l) => h >= 195 && h <= 235 && s > 0.3 && l > 0.45 },
  { k: "exit", c: "#f08a3c", is: (h, s, l) => h >= 10 && h < 45 && s > 0.5 && l > 0.3 },
  { k: "alt", c: "#e8d44d", is: (h, s, l) => h >= 45 && h < 75 && s > 0.45 && l > 0.3 },
  // Exile UI's purple squares round a mark (a door, a point to go to): dropped, a point of their own a small dot
  { k: "point", c: "#facc15", is: (h, s, l) => (h >= 270 || h < 10) && s > 0.2 && l > 0.08 && l <= 0.5 },
  { k: "boss", c: "#e05555", is: (h, s, l) => (h >= 345 || h < 10) && s > 0.5 && l > 0.5 },
];
/** The frame some pictures have (white: the start; orange: a layout), dropped. */
const FRAME = 8;

/** SVG path data of `mask`'s rings, those of fewer than `least` pixels dropped: each ring from its first point,
 * then by steps (relative), at half the picture's size: a few KB a map. */
function pathOf(mask, w, h, least) {
  const parts = [];
  for (const loop of rings(mask, w, h)) {
    let far = 0;
    for (let i = 1; i < loop.length; i++) if (Math.hypot(loop[i][0] - loop[0][0], loop[i][1] - loop[0][1]) > Math.hypot(loop[far][0] - loop[0][0], loop[far][1] - loop[0][1])) far = i;
    const ring = [...simplify(loop.slice(0, far + 1), 1).slice(0, -1), ...simplify([...loop.slice(far), loop[0]], 1).slice(0, -1)]
      .map(([x, y]) => [Math.round(x * SCALE), Math.round(y * SCALE)])
      .filter((p, i, all) => i === 0 || p[0] !== all[i - 1][0] || p[1] !== all[i - 1][1]);
    if (ring.length < 3 || area(ring) < least * SCALE * SCALE) continue;
    let d = `M${ring[0][0]} ${ring[0][1]}l`;
    for (let i = 1; i < ring.length; i++) {
      const dx = ring[i][0] - ring[i - 1][0], dy = ring[i][1] - ring[i - 1][1];
      d += (i > 1 && dx >= 0 ? " " : "") + dx + (dy >= 0 ? " " : "") + dy;
    }
    parts.push(d.replace("l ", "l") + "z");
  }
  return parts.join("");
}
const area = (ring) => {
  let s = 0;
  for (let i = 0; i < ring.length; i++) {
    const [x0, y0] = ring[i], [x1, y1] = ring[(i + 1) % ring.length];
    s += x0 * y1 - x1 * y0;
  }
  return Math.abs(s) / 2;
};
/** The maps' size, of the pictures' (600 × 600). */
const SCALE = 0.5;

/** Exile UI's squares (purple, or grey for an optional one; each round a door's icon or a white dot: a point to go
 * to) made what is in them: the square and its white frame cleared, a door left as it is, a point a dot of the
 * point's colour. `grey`: the picture's dark grey pixels, the grey squares' fill among them. */
function squares(masks, grey, w, h) {
  const at = (name) => KINDS.findIndex((k) => k.k === name);
  const purple = masks[at("point")], line = masks[at("line")], exit = masks[at("exit")], alt = masks[at("alt")];
  const fill = purple.map((v, i) => v | grey[i]);
  const seen = new Uint8Array(w * h);
  const dots = [];
  for (let i = 0; i < w * h; i++) {
    if (!fill[i] || seen[i]) continue;
    let x0 = w, y0 = h, x1 = 0, y1 = 0, n = 0;
    const stack = [i];
    seen[i] = 1;
    while (stack.length) {
      const p = stack.pop(), x = p % w, y = (p - x) / w;
      n++;
      x0 = Math.min(x0, x), y0 = Math.min(y0, y), x1 = Math.max(x1, x), y1 = Math.max(y1, y);
      for (const q of [p - 1, p + 1, p - w, p + w]) if (q >= 0 && q < w * h && fill[q] && !seen[q]) (seen[q] = 1), stack.push(q);
    }
    // a square: as wide as tall, filled (its fill, its icon and its frame; a speck, or a map's grey shading, is not)
    const bw = x1 - x0 + 1, bh = y1 - y0 + 1;
    if (n < 60 || bw > 70 || bh > 70 || Math.abs(bw - bh) > Math.max(bw, bh) * 0.35) continue;
    let filled = 0;
    for (let y = y0; y <= y1; y++) for (let x = x0; x <= x1; x++) filled += fill[y * w + x] | exit[y * w + x] | alt[y * w + x] | line[y * w + x];
    if (filled < bw * bh * 0.7) continue;
    const pad = 4;
    let door = false;
    for (let y = Math.max(0, y0 - pad); y <= Math.min(h - 1, y1 + pad); y++)
      for (let x = Math.max(0, x0 - pad); x <= Math.min(w - 1, x1 + pad); x++) {
        const q = y * w + x;
        if (exit[q] || alt[q]) door = true;
        line[q] = 0;
      }
    if (!door) dots.push([(x0 + x1) / 2, (y0 + y1) / 2]);
  }
  purple.fill(0);
  for (const [cx, cy] of dots)
    for (let y = Math.round(cy - 7); y <= cy + 7; y++)
      for (let x = Math.round(cx - 7); x <= cx + 7; x++)
        if (x >= 0 && y >= 0 && x < w && y < h && (x - cx) ** 2 + (y - cy) ** 2 <= 49) purple[y * w + x] = 1;
}

export async function vectorize(path) {
  const img = await decode(path);
  const { width: w, height: h, data } = img;
  const masks = KINDS.map(() => new Uint8Array(w * h));
  const grey = new Uint8Array(w * h);
  for (let y = FRAME; y < h - FRAME; y++)
    for (let x = FRAME; x < w - FRAME; x++) {
      const i = y * w + x;
      const [hue, s, l] = hsl(data[i * 4], data[i * 4 + 1], data[i * 4 + 2]);
      const k = KINDS.findIndex((kind) => kind.is(hue, s, l));
      if (k >= 0) masks[k][i] = 1;
      else if (s < 0.15 && l > 0.12 && l < 0.4) grey[i] = 1;
    }
  squares(masks, grey, w, h);
  // the lines a pixel wider, to be traced whole (a line one pixel wide breaks into specks)
  const line = masks[0], wide = new Uint8Array(w * h);
  for (let y = 1; y < h - 1; y++)
    for (let x = 1; x < w - 1; x++) {
      const i = y * w + x;
      if (line[i] || line[i - 1] || line[i + 1] || line[i - w] || line[i + w]) wide[i] = 1;
    }
  masks[0] = wide;
  const layers = [];
  KINDS.forEach((kind, i) => {
    const d = pathOf(masks[i], w, h, 3);
    if (d) layers.push({ k: kind.k, c: kind.c, d });
  });
  return { w: Math.round(w * SCALE), h: Math.round(h * SCALE), layers };
}

const svgOf = (m) =>
  `<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 ${m.w} ${m.h}"><rect width="${m.w}" height="${m.h}" fill="#0c0e16"/>${m.layers
    .map((l) => `<path fill="${l.c}" fill-rule="evenodd" d="${l.d}"/>`)
    .join("")}</svg>`;

/** The areas' maps of a game, from the pictures in `dir`, for the areas of its campaign. */
async function build(game, dir) {
  const campaign = JSON.parse(readFileSync(new URL(`${game}.json`, DATA), "utf8"));
  const ids = new Map(Object.keys(campaign.areas).map((id) => [id.toLowerCase(), id]));
  const out = { areas: {}, maps: [] };
  const lost = new Set();
  const files = readdirSync(dir)
    .filter((f) => /^\S+ [\d_]+\.(jpe?g|png)$/i.test(f))
    .sort((a, b) => a.localeCompare(b, "en", { numeric: true }));
  const names = new Set(files.map((f) => f.replace(/\.\w+$/, "")));
  for (const f of files) {
    const [, area, name] = /^(\S+) ([\d_]+)\./.exec(f);
    // a start, its layouts after it
    if (names.has(`${area} ${name}_1`)) continue;
    const id = ids.get(area.toLowerCase());
    if (!id) {
      lost.add(area);
      continue;
    }
    (out.areas[id] ??= []).push(out.maps.length);
    out.maps.push({ name, ...(await vectorize(join(dir, f))) });
  }
  if (lost.size) console.log(`${game}: pictures of no area: ${[...lost].join(", ")}`);
  const file = new URL(`maps-${game}.json`, DATA);
  writeFileSync(file, JSON.stringify(out) + "\n");
  console.log(`maps-${game}.json: ${out.maps.length} maps of ${Object.keys(out.areas).length} areas, ${(readFileSync(file).length / 1e6).toFixed(1)} MB`);
}

if (import.meta.main) {
  const args = process.argv.slice(2);
  if (args[0] === "--one") {
    const m = await vectorize(args[1]);
    const svg = svgOf(m);
    writeFileSync(args[2], svg);
    console.log(`${m.layers.map((l) => l.k).join(", ")}: ${svg.length} bytes`);
  } else {
    await build("poe1", join(args[0], "layouts", "zones"));
    await build("poe2", join(args[0], "layouts_2", "zones 2"));
  }
}
