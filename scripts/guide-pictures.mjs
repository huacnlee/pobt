// The pictures of the website's build guides, made again by one command after a guide or the game's tree changed:
//   POB_DIR=<Path of Building> POB2_DIR=<Path of Building for PoE2> bun scripts/guide-pictures.mjs
// Gems, items, passives and ascendancies come from where the app's own come from (ext/pobt-native: art.rs, tree_icons.rs,
// by tests/guide_pictures.rs), only those the guides name, Path of Exile's skills as skill-icons.mjs has them; each game's passive tree from Path of Building's art, packed for
// the pages to draw (guide-tree.mjs); and a picture of each guide's way through it, for a reader without scripts, painted
// as the pages do (guide-pictures.page.ts) in a Chrome or Edge without a window (BROWSER: another's path). All of it
// goes to website/public/game with manifest.json, which the pages read: that folder is the game's art and nothing else
// is, so taking it away takes the pictures off the site, whose pages then draw their own marks. It is committed: the
// site's own build needs no Path of Building. A picture that is not found ends it with its name.
import { spawn, spawnSync } from "node:child_process";
import { existsSync, mkdirSync, mkdtempSync, readdirSync, readFileSync, rmSync, statSync, writeFileSync } from "node:fs";
import { createRequire } from "node:module";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { saysPassives, SLOT_BASES } from "../src/leveling/core/builds.ts";
import { guides } from "./leveling-builds.mjs";
import { pobCode, pobXml, treeKey, wholeWay } from "../src/leveling/core/guide-page.ts";
import { packTree } from "./guide-tree.mjs";
import { putSkillIcons } from "./skill-icons.mjs";

const root = join(import.meta.dir, "..");
const out = join(root, "website/public/game");
const sharp = createRequire(join(root, "website/package.json"))("sharp");
const json = (f) => JSON.parse(readFileSync(f, "utf8"));
const refs = json(join(root, "src/leveling/data/builds-ref.json"));
const builds = guides().map((g) => g.build);
const games = [...new Set(builds.map((b) => b.game))];
const slug = (s) => s.toLowerCase().replace(/[^a-z0-9]+/g, "-").replace(/^-|-$/g, "");

/** What a gem of Path of Exile 2 is made of, shown on its card. */
const UNCUT = ["Uncut Skill Gem", "Uncut Support Gem", "Uncut Spirit Gem"];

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
  // a build of each ascendancy: Path of Exile 2 shows it in the middle of the tree
  const codes = builds.filter((b) => b.game === game).map((b) => [b.ascendancy, pobCode(pobXml(b, refs[game], "start", b.stages.at(-1), (s) => s.id))]);
  writeFileSync(join(temp, "builds.json"), JSON.stringify(Object.fromEntries(codes)));
  const ran = spawnSync("cargo", ["test", "--test", "guide_pictures"], {
    cwd: join(root, "ext/pobt-native"),
    env: { ...process.env, GUIDE_PICTURES: temp, GUIDE_BUILDS: join(temp, "builds.json"), GAME: game, PLAIN_BASES: [...Object.values(SLOT_BASES[game]), ...(game === "poe2" ? UNCUT : [])].join("|") },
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
  const of = { gems: {}, items: {}, passives: {}, classes: {} };
  for (const kind of ["gems", "items", "passives"]) for (const [name, file] of Object.entries(had[game][kind])) of[kind][name] = await keep(file, `${game}/${kind}/${slug(name)}`, kind === "items" ? 312 : 156);
  for (const [name, file] of Object.entries(had[game].classes)) of.classes[name] = await keep(file, `${game}/classes/${slug(name)}`, 900, 78);
  manifest[game] = of;
}
if (manifest.poe1) await putSkillIcons(out, manifest.poe1.gems, refs.poe1);

// ---- the trees
const jobs = [];
const made = {};
const [WIDTH, HEIGHT] = [1600, 900];
for (const game of games) {
  const own = builds.filter((b) => b.game === game);
  const g = refs[game];
  const names = [...new Set(own.map((b) => b.ascendancy))];
  made[game] = await packTree(had[game], { classes: names.map((n) => [g.classes[n].class, n]), out: join(out, game, "tree") });
  manifest[game].tree = { key: g.tree, ascendancies: names, stills: {} };
  for (const b of own.filter(saysPassives)) {
    const way = wholeWay(g.routes[b.id]);
    const places = Object.values(g.routes[b.id].places);
    const [xs, ys] = [places.map((p) => p[0]), places.map((p) => p[1])];
    const pad = game === "poe2" ? 900 : 600;
    jobs.push({
      ...{ file: `${game}/tree/${b.id}`, root: `/${game}/tree/`, classId: g.classes[b.ascendancy].class, ascendancy: b.ascendancy, ...way, width: WIDTH, height: HEIGHT },
      box: { x0: Math.min(...xs) - pad, y0: Math.min(...ys) - pad, x1: Math.max(...xs) + pad, y1: Math.max(...ys) + pad },
    });
    manifest[game].tree.stills[b.id] = { file: `${game}/tree/${b.id}.webp`, w: WIDTH, h: HEIGHT, of: treeKey(way) };
  }
}

const page = await Bun.build({ entrypoints: [join(import.meta.dir, "guide-pictures.page.ts")], target: "browser" });
if (!page.success) throw new AggregateError(page.logs);
const script = await page.outputs[0].text();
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
    if (url.pathname === "/jobs") return Response.json(jobs);
    if (/^\/poe[12]\/tree\/[\w.-]+$/.test(url.pathname)) return new Response(Bun.file(join(out, url.pathname)));
    if (url.pathname === "/save") {
      const { file } = await keep(Buffer.from(await q.arrayBuffer()), arg, WIDTH, 74);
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
console.log(`${files.length} files, ${kb(files.reduce((n, f) => n + f.size, 0))}; the guides' trees ${kb(sizes)}; the largest ${files.sort((a, b) => b.size - a.size).slice(0, 3).map((f) => `${f.name.slice(out.length + 1)} ${kb(f.size)}`).join(", ")}`);
try {
  rmSync(temp, { recursive: true, force: true, maxRetries: 5, retryDelay: 300 });
} catch {
  // the browser may hold its profile a little longer
}
for (const g of games) console.log(`${g}'s tree: ${made[g].pages} pages of art, ${made[g].full} KB at their size, ${made[g].all} KB with the smaller copies; tree.json ${made[g].tree} KB, mini.webp ${made[g].mini} KB`);
process.exit(0);
