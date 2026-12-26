// The passive tree of the website's build guides as the browser loads it, of a game's tree and art as the app has them
// (service/tree.lua `geometry` and `art`, by scripts/guide-pictures.mjs): tree.json, the words of its passives in each
// language, and the art in pages. A page holds what is seen together (the icons of one part of the tree), so a view
// loads those it shows; each is had at its size, a half and a quarter, and all at an eighth in one picture (mini.webp),
// which is all the whole tree on a screen needs: src/editor/pages/tree/detail.ts chooses. What is in the files, and how
// they are read again: website/src/lib/tree-data.ts.
import { mkdirSync, statSync, writeFileSync } from "node:fs";
import { createRequire } from "node:module";
import { join } from "node:path";
import { statLines } from "../src/leveling/core/guide-page.ts";

const sharp = createRequire(join(import.meta.dir, "../website/package.json"))("sharp");

/** The most pixels a side of a page of several sprites. */
const PAGE = 1024;
/** Between two sprites of a page: at an eighth of its size each still has pixels of its own. */
const GAP = 8;
/** A sprite this large is a page of its own. */
const OWN = 360;
/** A page is had no larger than this a side: a picture decoded takes four bytes a pixel. */
const MOST = 2048;
/** An icon at more places than this is no one part of the tree's. */
const MANY = 6;

/** A name as the app writes it: without the mark of a support, which a passive named as one gets from the dictionary. */
const plain = (name) => name?.replace(/\s*[（(]辅[）)]$/, "").trim();

/** A line of Path of Building's without its marks of colour. */
const uncoloured = (line) => line.replace(/\^(x[0-9A-Fa-f]{6}|[0-9])/g, "");

const up = (n) => Math.ceil(n / GAP) * GAP;

/** Where `items` (`w`, `h`) go on a page of rows no wider or taller than `side`, the tallest first; null when they do not fit. */
export function rows(items, side = PAGE) {
  const at = new Map();
  let [x, y, tall, wide] = [GAP, GAP, 0, 0];
  for (const i of [...items].sort((a, b) => b.h - a.h || b.w - a.w)) {
    const [w, h] = [up(i.w) + GAP, up(i.h) + GAP];
    if (x + w > side && x > GAP) [x, y, tall] = [GAP, y + tall, 0];
    at.set(i, [x, y]);
    x += w;
    tall = Math.max(tall, h);
    wide = Math.max(wide, x);
  }
  return items.length > 1 && (y + tall > side || wide > side) ? null : { at, w: wide, h: y + tall };
}

/** `items` in pages, those near each other on the tree together. */
export function pagesOf(items) {
  const page = rows(items);
  if (page) return [page];
  const span = (k) => Math.max(...items.map((i) => i[k])) - Math.min(...items.map((i) => i[k]));
  const k = span("x") >= span("y") ? "x" : "y";
  const list = [...items].sort((a, b) => a[k] - b[k]);
  const half = list.length >> 1;
  return [...pagesOf(list.slice(0, half)), ...pagesOf(list.slice(half))];
}

/** A picture of raw pixels at half its size, each pixel the average of the four it covers by their alpha, as the app makes
 * its smaller copies (images.rs `half`). Its sides are even. */
export function halved({ data, w, h }) {
  const [hw, hh] = [w >> 1, h >> 1];
  const out = Buffer.alloc(hw * hh * 4);
  for (let y = 0; y < hh; y++) {
    for (let x = 0; x < hw; x++) {
      const a = (y * 2 * w + x * 2) * 4;
      let [r, g, b, alpha] = [0, 0, 0, 0];
      for (const i of [a, a + 4, a + w * 4, a + w * 4 + 4]) {
        const o = data[i + 3];
        r += data[i] * o;
        g += data[i + 1] * o;
        b += data[i + 2] * o;
        alpha += o;
      }
      const to = (y * hw + x) * 4;
      const by = Math.max(alpha, 1);
      out[to] = Math.round(r / by);
      out[to + 1] = Math.round(g / by);
      out[to + 2] = Math.round(b / by);
      out[to + 3] = Math.round(alpha / 4);
    }
  }
  return { data: out, w: hw, h: hh };
}

/** The tree without the ascendancies no guide is of: a page shows its build's alone. */
function ofGuides(geometry, classes) {
  const asc = geometry.asc.filter((a) => classes.some(([, name]) => a.name === name || a.id === name));
  const to = geometry.asc.map((a) => asc.indexOf(a) + 1);
  const n = geometry.nodes;
  const kept = n.id.flatMap((_, i) => (!n.asc[i] || to[n.asc[i] - 1] ? [i] : []));
  const nodes = Object.fromEntries(Object.entries(n).map(([k, list]) => [k, kept.map((i) => (k === "asc" && list[i] ? to[list[i] - 1] : list[i]))]));
  const has = new Set(nodes.id);
  return { ...geometry, asc, nodes, edges: geometry.edges.filter(([a, b]) => has.has(a) && has.has(b)) };
}

/** `art` with the sprites it lacks of the builds in `trees` (by ascendancy), and each one's passives drawn otherwise:
 * `[id, on, off, hover, effect]`. */
function withOwn(art, trees, geometry) {
  const has = new Set(geometry.nodes.id);
  const [images, sprites] = [[...art.images], [...art.sprites]];
  const imageAt = new Map(images.map((i, n) => [i.path, n + 1]));
  const keyOf = (of, [image, ...rest]) => JSON.stringify([of.images[image - 1].path, ...rest]);
  const known = new Map(sprites.map((s, n) => [keyOf(art, s), n + 1]));
  const own = {};
  for (const [asc, { art: other }] of Object.entries(trees)) {
    const number = (s) => {
      if (!s) return 0;
      const sprite = other.sprites[Math.abs(s) - 1];
      const key = keyOf(other, sprite);
      if (!known.has(key)) {
        const image = other.images[sprite[0] - 1];
        if (!imageAt.has(image.path)) imageAt.set(image.path, images.push(image));
        known.set(key, sprites.push([imageAt.get(image.path), ...sprite.slice(1)]));
      }
      return Math.sign(s) * known.get(key);
    };
    const row = new Map(art.nodes.id.map((id, i) => [id, i]));
    own[asc] = other.nodes.id.flatMap((id, i) => {
      if (!has.has(id) || !row.has(id)) return [];
      const cols = ["baseOn", "baseOff", "baseHover", "effect"];
      const now = cols.map((c) => number(other.nodes[c][i]));
      return cols.some((c, k) => keyed(art, art.nodes[c][row.get(id)]) !== keyed({ images, sprites }, now[k])) ? [[id, ...now]] : [];
    });
  }
  return { art: { ...art, images, sprites }, own };
}
/** What sprite `s` of `art` shows. */
const keyed = (art, s) => (s ? `${Math.sign(s)}${JSON.stringify([art.images[art.sprites[Math.abs(s) - 1][0] - 1].path, ...art.sprites[Math.abs(s) - 1].slice(1)])}` : "");

/** Writes the tree of one game to `out` (public/game/<game>/tree). `raw`: what
 * ext/pobt-native/tests/guide_pictures.rs says of it; `classes`: `[class id, ascendancy]` of the guides, as they name it. */
export async function packTree(raw, { classes, out }) {
  mkdirSync(out, { recursive: true });
  const { words, shifts } = raw;
  const geometry = ofGuides(raw.geometry, classes);
  const { art, own } = withOwn(raw.art, raw.own, geometry);
  const decoded = new Map();
  const pixels = (i) => {
    const img = art.images[i];
    let p = decoded.get(i);
    if (!p) decoded.set(i, (p = sharp(img.absolute ? img.path : `${art.root}/${img.path}`).ensureAlpha().raw().toBuffer({ resolveWithObject: true })));
    return p;
  };

  // ---- the sprites drawn, and where
  const wanted = new Map();
  /** Sprite `s` is drawn at (x, y); `kind`: what it is seen with. */
  const use = (s, kind, x = 0, y = 0) => {
    if (!s) return;
    const n = Math.abs(s);
    const u = wanted.get(n) ?? { kind, places: [] };
    u.places.push([x, y]);
    wanted.set(n, u);
  };
  const idOf = (name) => geometry.asc.find((a) => a.name === name || a.id === name).id;
  const classArt = art.classArt.filter(([c, , , , who]) => classes.some(([own, asc]) => own === c && (!who || who === "*" || who === asc || who === idOf(asc))));
  for (const [, s, x, y] of classArt) use(s, "class", x, y);
  use(art.background, "ground");
  // the art numbers the ascendancies in an order of its own
  const ascOf = (at) => (at ? geometry.asc.findIndex((a) => a.id === art.asc[at - 1].id) + 1 : 0);
  const groups = art.groups.filter((g) => !g[4] || ascOf(g[4]));
  for (const [x, y, s] of groups) use(s, "group", x, y);
  const at = new Map(geometry.nodes.id.map((id, i) => [id, [geometry.nodes.x[i], geometry.nodes.y[i]]]));
  const n = art.nodes;
  const shown = n.id.flatMap((id, i) => (at.has(id) ? [i] : []));
  for (const i of shown) {
    const p = at.get(n.id[i]);
    use(n.baseOff[i], "off", ...p);
    use(n.baseHover[i], "off", ...p);
    use(n.baseOn[i], "on", ...p);
    use(n.frameOff[i], "frame", ...p);
    use(n.frameOn[i], "frame", ...p);
    use(n.effect[i], n.effect[i] < 0 ? "lit" : "effect", ...p);
  }
  for (const [id, on, off, hover, effect] of Object.values(own).flat()) for (const [s, kind] of [[on, "on"], [off, "off"], [hover, "off"], [effect, effect < 0 ? "lit" : "effect"]]) use(s, kind, ...at.get(id));
  // in an order of its own: Path of Building's is another each time
  const connectors = art.connectors.filter((c) => at.has(c[0]) && at.has(c[1])).sort((a, b) => a[0] - b[0] || a[1] - b[1] || a[2] - b[2] || a[3] - b[3] || a[4] - b[4]);
  // a connection is lit or not: the way a click would take is the app's
  const connArt = art.connArt.map((of, i) => (of ? [of[0], 0, of[2]].map((s, state) => (use(s, `line${Math.floor(i / 10)}${state}`), s ?? 0)) : [0, 0, 0]));

  // ---- each picture once, however many sprites it is
  const cells = new Map();
  const cellOf = new Map();
  for (const [s, u] of wanted) {
    const [image, u0, v0, u1, v1] = art.sprites[s - 1];
    const { data, info } = await pixels(image - 1);
    const [x, y] = [Math.round(u0 * info.width), Math.round(v0 * info.height)];
    const [w, h] = [Math.round(u1 * info.width) - x, Math.round(v1 * info.height) - y];
    const part = Buffer.concat(Array.from({ length: h }, (_, r) => data.subarray(((y + r) * info.width + x) * 4, ((y + r) * info.width + x + w) * 4)));
    const key = `${w}x${h}:${Bun.hash(part)}`;
    const cell = cells.get(key) ?? { part, w, h, kind: u.kind, places: [] };
    cell.places.push(...u.places);
    cells.set(key, cell);
    cellOf.set(s, cell);
  }
  const kinds = new Map();
  for (const c of cells.values()) {
    const m = c.places.length;
    [c.x, c.y] = [0, 1].map((k) => c.places.reduce((sum, p) => sum + p[k], 0) / m);
    const kind = Math.max(c.w, c.h) >= OWN ? c : (c.kind === "on" || c.kind === "off") && m > MANY ? `${c.kind} everywhere` : c.kind;
    kinds.set(kind, [...(kinds.get(kind) ?? []), c]);
  }
  const pages = [...kinds.values()].flatMap(pagesOf);

  // ---- the pages, and the small copy of them all
  const images = [];
  const minis = [];
  for (const [p, page] of pages.entries()) {
    // each sprite's edge goes on round it, so what a smaller copy mixes in there is its own
    const parts = await Promise.all(
      [...page.at].map(async ([c, [left, top]]) => {
        c.page = p + 1;
        c.at = [left, top];
        const grow = { left: GAP / 2, top: GAP / 2, right: up(c.w) - c.w + GAP / 2, bottom: up(c.h) - c.h + GAP / 2 };
        return { input: await sharp(c.part, { raw: { width: c.w, height: c.h, channels: 4 } }).extend({ ...grow, extendWith: "copy" }).png().toBuffer(), left: left - GAP / 2, top: top - GAP / 2 };
      }),
    );
    const whole = await sharp({ create: { width: page.w, height: page.h, channels: 4, background: "#0000" } }).composite(parts).raw().toBuffer();
    // icons keep their detail; the large pictures are soft and dark
    const quality = page.at.size > 1 ? 82 : 78;
    const copies = [];
    let copy = { data: whole, w: page.w, h: page.h };
    while (Math.max(copy.w, copy.h) > MOST) {
      copy = halved(copy);
      for (const c of page.at.keys()) [c.at, c.w, c.h] = [c.at.map((v) => v / 2), c.w / 2, c.h / 2];
    }
    const { w, h } = copy;
    for (let times = 0; times < 3; times++) {
      const file = `${p + 1}${times ? `-${times}` : ""}.webp`;
      await sharp(copy.data, { raw: { width: copy.w, height: copy.h, channels: 4 } }).webp({ quality, alphaQuality: 90, effort: 5 }).toFile(join(out, file));
      copies.push(file);
      copy = halved(copy);
    }
    minis.push({ w: copy.w, h: copy.h, input: await sharp(copy.data, { raw: { width: copy.w, height: copy.h, channels: 4 } }).png().toBuffer() });
    images.push({ w, h, copies });
  }
  const mini = rows(minis, MOST);
  if (!mini) throw new Error("the small copies do not fit one picture");
  await sharp({ create: { width: mini.w, height: mini.h, channels: 4, background: "#0000" } })
    .composite([...mini.at].map(([m, [left, top]]) => ({ input: m.input, left, top })))
    .webp({ quality: 84, alphaQuality: 92, effort: 6 })
    .toFile(join(out, "mini.webp"));
  for (const [i, m] of minis.entries()) images[i].copies.push(`mini.webp#${[...mini.at.get(m), m.w, m.h].join(",")}`);

  // ---- the numbers
  const numbers = new Map([...wanted.keys()].sort((a, b) => a - b).map((s, i) => [s, i + 1]));
  const as = (s) => (s ? Math.sign(s) * numbers.get(Math.abs(s)) : 0);
  const { id, x, y, t, r, hit, asc } = geometry.nodes;
  const index = new Map(n.id.map((node, i) => [node, i]));
  const art1 = (col) => id.map((node) => (index.has(node) ? as(n[col][index.get(node)]) : 0));
  const tree = {
    key: geometry.key,
    scale: art.artScale ?? null,
    size: geometry.size,
    maxZoom: geometry.maxZoom,
    ring: geometry.ring,
    bounds: geometry.bounds,
    asc: geometry.asc.map((a) => [a.id, a.name]),
    shifts: Object.fromEntries(Object.values(shifts).flatMap((s) => (s ? [[s.id, { dx: s.dx, dy: s.dy }]] : []))),
    // each passive that is another with an ascendancy's class
    own: Object.fromEntries(Object.entries(own).map(([asc, list]) => [idOf(asc), list.map(([node, ...sprites]) => [node, ...sprites.map(as)])])),
    edges: geometry.edges.map(([a, b, ...arc]) => [a, b, ...arc.map((v, i) => (i < 3 ? Math.round(v) : v))]).sort((a, b) => a[0] - b[0] || a[1] - b[1]),
    images: images.map((i) => [i.w, i.h, ...i.copies]),
    sprites: [...numbers.keys()].map((s) => {
      const c = cellOf.get(s);
      const [, , , , , hw, hh, dim] = art.sprites[s - 1];
      if (dim) throw new Error("an icon of the tree has no dimmed copy: the website draws none itself");
      return [c.page, ...c.at, c.w, c.h, hw, hh];
    }),
    background: as(art.background),
    classArt: classArt.map(([c, s, ...rest]) => [c, as(s), ...rest]),
    groups: groups.map(([gx, gy, s, half, asc]) => [gx, gy, as(s), half, ascOf(asc)]),
    connArt: connArt.map((of) => of.map(as)),
    nodes: { id, x, y, t, r, hit, asc, on: art1("baseOn"), off: art1("baseOff"), hover: art1("baseHover"), frameOn: art1("frameOn"), frameOff: art1("frameOff"), effect: art1("effect"), under: id.map((node) => (index.has(node) ? n.under[index.get(node)] : 0)) },
    // an orbit's art lit is mostly where it is unlit
    connectors: connectors.map((c) => {
      const line = c[2] === 0;
      const [plain, lit, set] = [c.slice(3, 10), line ? [] : c.slice(10, 17), c[line ? 10 : 17] ?? 0];
      return [c[0], c[1], c[2], set, ...plain, ...(lit.length && lit.join() !== plain.join() ? lit : [])];
    }),
  };
  writeFileSync(join(out, "tree.json"), JSON.stringify(tree));
  // a passive's words are often another's too
  for (const [language, of] of Object.entries({ en: null, "zh-CN": "zh-rCN" })) {
    const texts = [];
    const known = new Map();
    const place = ({ name, stats, own }) => {
      const text = [name, plain(own["zh-rCN"].name) ?? name, plain(own["zh-rTW"].name) ?? "", ...statLines(stats, of ? own[of].stats : []).map(uncoloured)];
      const key = JSON.stringify(text);
      if (!known.has(key)) known.set(key, texts.push(text) - 1);
      return known.get(key);
    };
    const places = id.map((node) => place(words[node]));
    const others = Object.entries(raw.own).map(([asc, o]) => [idOf(asc), Object.entries(o.words).filter(([node, w]) => at.has(+node) && JSON.stringify(w) !== JSON.stringify(words[node])).map(([node, w]) => [+node, place(w)])]);
    writeFileSync(join(out, `words.${language}.json`), JSON.stringify({ of: places, own: Object.fromEntries(others), texts }));
  }
  const kb = (f) => Math.round(statSync(join(out, f)).size / 1024);
  const files = images.flatMap((i) => i.copies.filter((c) => !c.includes("#")));
  return { pages: images.length, mini: kb("mini.webp"), full: images.reduce((sum, i) => sum + kb(i.copies[0]), 0), all: files.reduce((sum, f) => sum + kb(f), 0), tree: kb("tree.json") };
}
