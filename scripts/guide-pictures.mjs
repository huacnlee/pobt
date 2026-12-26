// The pictures of the website's build guides, made again by one command after a guide or the game's tree changed:
//   POB_DIR=<Path of Building> POB2_DIR=<Path of Building for PoE2> bun scripts/guide-pictures.mjs
// Gems, items, passives and ascendancies come from where the app's own come from (ext/pobt-native: art.rs, tree_icons.rs,
// by tests/guide_pictures.rs), only those the guides name; the passive trees are painted from Path of Building's art with
// the editor's drawing (guide-pictures.page.ts) in a Chrome or Edge without a window (BROWSER: another's path). All of it
// goes to website/public/game with manifest.json, which the pages read: that folder is the game's art and nothing else
// is, so taking it away takes the pictures off the site, whose pages then draw their own marks. It is committed: the
// site's own build needs no Path of Building. A picture that is not found ends it with its name.
import { spawn, spawnSync } from "node:child_process";
import { existsSync, mkdirSync, mkdtempSync, readdirSync, readFileSync, rmSync, statSync, writeFileSync } from "node:fs";
import { createRequire } from "node:module";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { setsOf, takenBy, treeKey } from "../src/leveling/core/guide-page.ts";
import { namesOf, SLOT_BASES, VARIANTS } from "../src/leveling/core/builds.ts";

const root = join(import.meta.dir, "..");
const out = join(root, "website/public/game");
const sharp = createRequire(join(root, "website/package.json"))("sharp");
const json = (f) => JSON.parse(readFileSync(f, "utf8"));
const refs = json(join(root, "src/leveling/data/builds-ref.json"));
const builds = readdirSync(join(root, "src/leveling/builds")).filter((f) => f.endsWith(".json")).map((f) => json(join(root, "src/leveling/builds", f)));
const games = [...new Set(builds.map((b) => b.game))];
const slug = (s) => s.toLowerCase().replace(/[^a-z0-9]+/g, "-").replace(/^-|-$/g, "");

const browser = [
  process.env.BROWSER,
  "C:/Program Files/Google/Chrome/Application/chrome.exe",
  "C:/Program Files (x86)/Microsoft/Edge/Application/msedge.exe",
  "/Applications/Google Chrome.app/Contents/MacOS/Google Chrome",
  "/usr/bin/google-chrome",
  "/usr/bin/chromium",
].find((p) => p && existsSync(p));
if (!browser) throw new Error("no Chrome or Edge: say where one is with BROWSER");

// ---- where everything is, by the app's own code
const temp = mkdtempSync(join(tmpdir(), "guide-pictures-"));
const had = {};
for (const game of games) {
  const ran = spawnSync("cargo", ["test", "--test", "guide_pictures"], {
    cwd: join(root, "ext/pobt-native"),
    env: { ...process.env, GUIDE_PICTURES: temp, GAME: game, PLAIN_BASES: Object.values(SLOT_BASES[game]).join("|") },
    encoding: "utf8",
  });
  if (ran.status !== 0) throw new Error(ran.stdout + ran.stderr);
  had[game] = json(join(temp, `${game}.json`));
}

rmSync(out, { recursive: true, force: true });
const manifest = {};
/** `file` as WebP no larger than `most` points each way; what the page needs to show it. */
async function keep(file, name, most, quality = 82) {
  const to = join(out, `${name}.webp`);
  mkdirSync(join(to, ".."), { recursive: true });
  const { width, height } = await sharp(file).resize({ width: most, height: most, fit: "inside", withoutEnlargement: true }).webp({ quality, effort: 6 }).toFile(to);
  return { file: `${name}.webp`, w: width, h: height };
}
for (const game of games) {
  const of = { gems: {}, items: {}, passives: {}, classes: {}, trees: {}, whole: {} };
  for (const kind of ["gems", "items", "passives"]) for (const [name, file] of Object.entries(had[game][kind])) of[kind][name] = await keep(file, `${game}/${kind}/${slug(name)}`, kind === "items" ? 312 : 156);
  for (const [name, file] of Object.entries(had[game].classes)) of.classes[name] = await keep(file, `${game}/classes/${slug(name)}`, 900, 78);
  manifest[game] = of;
}

// ---- the trees
const jobs = [];
const places = Object.fromEntries(games.map((g) => {
  // the places are the same for every class
  const { nodes: n, asc } = Object.values(had[g].trees)[0].geometry;
  return [g, new Map(n.id.map((id, i) => [id, [n.x[i], n.y[i], n.asc[i] ? asc[n.asc[i] - 1].id : null]]))];
}));
/** The part of the tree round `ids`, no narrower than `least`, of the shape `wide` to 1. */
function frame(game, ids, pad, least, wide) {
  const at = ids.map((id) => places[game].get(id) ?? (() => { throw new Error(`${game}: no node ${id} in the tree`); })());
  const [xs, ys] = [at.map((p) => p[0]), at.map((p) => p[1])];
  let [w, h] = [Math.max(...xs) - Math.min(...xs) + pad * 2, Math.max(...ys) - Math.min(...ys) + pad * 2];
  [w, h] = [Math.max(w, least), Math.max(h, least / wide)];
  if (w / h < wide) w = h * wide;
  else h = w / wide;
  return { x: Math.round((Math.max(...xs) + Math.min(...xs) - w) / 2), y: Math.round((Math.max(...ys) + Math.min(...ys) - h) / 2), w: Math.round(w), h: Math.round(h) };
}
for (const b of builds) {
  const g = refs[b.game];
  const route = g.routes[b.id];
  const cls = g.classes[b.ascendancy];
  const ascId = [...new Set(Object.values(route.ascended).flat().map((id) => places[b.game].get(id)[2]))][0];
  const trees = (manifest[b.game].trees[b.id] = {});
  const made = new Map();
  const add = (stage, variant, kind, picture, box, widths) => {
    const key = JSON.stringify([kind, picture, box]);
    const file = made.get(key) ?? `${b.game}/trees/${b.id}/${[stage, kind, variant === "rich" && "rich"].filter(Boolean).join("-")}`;
    if (!made.has(key)) {
      made.set(key, file);
      jobs.push({ file, game: b.game, classId: cls.class, own: ascId ? [ascId] : [], box, widths, ...picture });
    }
    // where the guides' passives are in it, in percent
    const spots = {};
    for (const n of namesOf(b).passive) {
      const { node } = g.passives[n];
      const [x, y, of] = places[b.game].get(node) ?? [];
      const at = [((x - box.x) / box.w) * 100, ((y - box.y) / box.h) * 100].map((p) => Math.round(p * 100) / 100);
      if (([...picture.had, ...picture.now, ...(picture.sets ?? []).flat()].includes(node) || (kind === "ascend" && of === ascId)) && at.every((p) => p > 0 && p < 100)) spots[n] = at;
    }
    const to = kind === "whole" ? (manifest[b.game].whole[b.id] ??= {}) : ((trees[stage] ??= {})[kind] ??= {});
    to[variant] = { file, widths, h: Math.round((box.h * widths.at(-1)) / box.w), of: treeKey(picture), spots };
  };
  const [pad, least] = b.game === "poe2" ? [520, 2700] : [380, 1900];
  for (const v of VARIANTS) {
    // one for the guide: all that is had in the end
    const end = takenBy(b, route, b.stages.at(-1), v);
    add("", v, "whole", { had: [route.start], now: [...end.had, ...end.now], sets: setsOf(route, b.stages.at(-1), v) }, frame(b.game, [route.start, ...VARIANTS.flatMap((w) => [...Object.values(route.taken[w]).flat(), ...Object.values(route.sets?.[w] ?? {}).flat(2)])], pad, least, 1.25), [1600]);
    let asc = [];
    for (const s of b.stages) {
      const t = takenBy(b, route, s, v);
      const before = b.stages[b.stages.indexOf(s) - 1];
      const was = before ? setsOf(route, before, v) : [[], []];
      const sets = setsOf(route, s, v);
      const all = { had: [route.start, ...t.had], now: t.now, sets };
      const added = [...t.now, ...sets.flatMap((x, n) => x.filter((id) => !was[n].includes(id)))];
      const joints = route.edges.filter(([x, z]) => added.includes(x) !== added.includes(z)).flat().filter((id) => all.had.includes(id));
      add(s.id, v, "part", all, frame(b.game, added.length ? [...added, ...joints] : all.had, pad, least, 1.25), [720, 1280]);
      const mine = route.ascended[s.id];
      if (mine.some((id) => !asc.includes(id))) {
        const ids = [...places[b.game]].filter(([, p]) => p[2] === ascId).map(([id]) => id);
        const own = { had: mine.filter((id) => asc.includes(id)), now: mine.filter((id) => !asc.includes(id)) };
        add(s.id, v, "ascend", own, frame(b.game, ids, 260, 1000, 1), [440, 880]);
      }
      asc = mine;
    }
  }
}

const page = await Bun.build({ entrypoints: [join(import.meta.dir, "guide-pictures.page.ts")], target: "browser" });
if (!page.success) throw new AggregateError(page.logs);
const script = await page.outputs[0].text();
const allowed = new Set(games.flatMap((g) => Object.values(had[g].trees).flatMap(({ art }) => art.images.map((i) => (i.absolute ? i.path : `${art.root}/${i.path}`)))));
let sizes = 0;
const done = Promise.withResolvers();
const server = Bun.serve({
  port: 0,
  hostname: "127.0.0.1",
  maxRequestBodySize: 1 << 28,
  idleTimeout: 0,
  async fetch(q) {
    const url = new URL(q.url);
    const arg = decodeURIComponent(url.search.slice(1));
    if (url.pathname === "/jobs") return Response.json({ jobs });
    if (url.pathname === "/tree") {
      const [game, classId] = arg.split("/");
      return Response.json(had[game].trees[classId]);
    }
    if (url.pathname === "/file") return allowed.has(arg) ? new Response(Bun.file(arg)) : new Response("", { status: 404 });
    if (url.pathname === "/save") {
      const { file } = await keep(Buffer.from(await q.arrayBuffer()), arg, 1600, 74);
      sizes += statSync(join(out, file)).size;
      return new Response();
    }
    if (url.pathname === "/done") {
      const wrong = await q.text();
      if (wrong) done.reject(new Error(wrong));
      else done.resolve();
      return new Response();
    }
    if (url.pathname === "/page.js") return new Response(script, { headers: { "content-type": "text/javascript" } });
    return new Response('<!doctype html><script type="module" src="/page.js"></script>', { headers: { "content-type": "text/html" } });
  },
});
const shown = spawn(browser, ["--headless=new", "--no-first-run", "--disable-extensions", `--user-data-dir=${join(temp, "profile")}`, `http://127.0.0.1:${server.port}/`], { stdio: "ignore" });
try {
  await done.promise;
} finally {
  shown.kill();
  server.stop(true);
}
writeFileSync(join(out, "manifest.json"), `${JSON.stringify(manifest, null, 1)}\n`);
const files = readdirSync(out, { recursive: true, withFileTypes: true }).filter((f) => f.isFile()).map((f) => ({ name: join(f.parentPath, f.name), size: statSync(join(f.parentPath, f.name)).size }));
const kb = (n) => `${Math.round(n / 1024)} KB`;
console.log(`${files.length} files, ${kb(files.reduce((n, f) => n + f.size, 0))}; the trees ${kb(sizes)}; the largest ${files.sort((a, b) => b.size - a.size).slice(0, 3).map((f) => `${f.name.slice(out.length + 1)} ${kb(f.size)}`).join(", ")}`);
try {
  rmSync(temp, { recursive: true, force: true, maxRetries: 5, retryDelay: 300 });
} catch {
  // the browser may hold its profile a little longer
}
process.exit(0);
