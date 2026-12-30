// The golden builds (ext/pobt-native/tests/golden) on the page's engine: its numbers against those the app's LuaJIT gives.
// `node web/engine/golden.mjs poe1|poe2 <POB folder>`; builds go to a few processes at a time (GOLDEN_JOBS).
import { fork } from "node:child_process";
import { readdirSync, readFileSync } from "node:fs";
import { fileURLToPath } from "node:url";
import { boot } from "./node.mjs";

const self = fileURLToPath(import.meta.url);
const golden = new URL("../../ext/pobt-native/tests/golden/", import.meta.url);
const rust = readFileSync(new URL("../../ext/pobt-native/tests/golden.rs", import.meta.url), "utf8");
const words = (name) => [...new RegExp(`const ${name}: [^=]+= &?\\[([^\\]]*)\\]`).exec(rust)[1].matchAll(/"([^"]+)"/g)].map((m) => m[1]);
const reader = /r#"([^]*?)"#;/.exec(rust)[1];
const close = (x, y) => Math.abs(x - y) <= 1e-6 * Math.max(Math.abs(x), Math.abs(y), 1);
const [, , game, dir, part] = process.argv;

if (part === undefined) {
  const names = readdirSync(new URL(`corpus/${game}/`, golden)).filter((f) => f.endsWith(".xml"));
  const jobs = Math.min(names.length, Number(process.env.GOLDEN_JOBS ?? 6));
  const t = performance.now();
  let bad = 0;
  let same = 0;
  await Promise.all(Array.from({ length: jobs }, (_, i) => new Promise((done) => {
    const p = fork(self, [game, dir, `${i}/${jobs}`], { execArgv: ["--max-old-space-size=2048"] });
    p.on("message", ({ id, ms, moved }) => {
      if (moved.length) bad++;
      else same++;
      if (moved.length || process.env.GOLDEN_VERBOSE) console.log(`${moved.length ? "✗" : "✓"} ${id} (${ms} ms)${moved.slice(0, 12).map((m) => `\n    ${m}`).join("")}`);
    });
    p.on("exit", (code) => {
      if (code) bad++;
      done();
    });
  })));
  console.log(`${game}: ${same} of ${names.length} the same, in ${Math.round((performance.now() - t) / 1000)} s`);
  process.exit(bad || same !== names.length ? 1 : 0);
} else {
  const [i, n] = part.split("/").map(Number);
  const base = JSON.parse(readFileSync(new URL(`${game}.json`, golden), "utf8")).builds;
  const { engine } = boot(dir);
  engine.call("__web_register", "golden", reader);
  const call = (op, args = {}) => {
    const r = JSON.parse(engine.request(op, JSON.stringify(args)));
    if (r.err !== undefined) throw new Error(`${op}: ${r.err}`);
    return r.ok;
  };
  const files = readdirSync(new URL(`corpus/${game}/`, golden)).filter((f) => f.endsWith(".xml")).sort();
  for (const [k, file] of files.entries()) {
    if (k % n !== i) continue;
    const id = file.slice(0, -4);
    const moved = [];
    const t = performance.now();
    try {
      const s = call("open", { xml: readFileSync(new URL(`corpus/${game}/${file}`, golden), "utf8"), name: id });
      const r = call("golden.read", { stats: words("STATS"), minion: words("MINION_STATS") });
      const o = call("overview.read");
      const warnings = [...(call("sidebar").warnings ?? [])].sort();
      const now = {
        class: s.className, ascendancy: s.ascendClassName, level: s.level, points: [s.pointsUsed, s.ascUsed], skill: r.skill, warnings,
        overview: { headline: (o.headline ?? []).map((h) => `${h.label ?? ""}: ${h.value ?? ""}`), hints: (o.hints ?? []).map((h) => h.kind) },
      };
      const sorted = (v) => JSON.stringify(v, (_, x) => (x && typeof x === "object" && !Array.isArray(x) ? Object.fromEntries(Object.entries(x).sort()) : x));
      for (const key of Object.keys(now)) if (sorted(now[key]) !== sorted(base[id][key])) moved.push(`${key}: ${sorted(base[id][key])} -> ${sorted(now[key])}`);
      for (const key of new Set([...Object.keys(base[id].stats), ...Object.keys(r.stats)])) {
        const [x, y] = [base[id].stats[key], r.stats[key]];
        if (typeof x !== "number" || typeof y !== "number" || !close(x, y)) moved.push(`${key}: ${x} -> ${y}`);
      }
    } catch (e) {
      moved.push(String(e.message).split("\n").slice(0, 4).join(" | "));
    }
    process.send({ id, ms: Math.round(performance.now() - t), moved });
  }
  process.disconnect();
}
