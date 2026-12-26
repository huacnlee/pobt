// The leagues the build guides' trade links open in, as each realm has them now, into website/src/lib/leagues.json with
// the day they were read. Run it when a league starts; the website's workflow runs it before each build too.
//   bun scripts/guide-leagues.mjs
// Tencent's trade site lists its own; the official one answers no script, so its leagues are read where the app reads
// them for its prices. A source that does not answer keeps what the file had, and the day with it: it ends with an error.
import { readFileSync, writeFileSync } from "node:fs";
import { join } from "node:path";

const OUT = join(import.meta.dir, "../website/src/lib/leagues.json");
const tencent = { pick: (v) => v.result.map((l) => l.id).filter((n) => !n.includes("（")), last: "永久" };
const official = { pick: (v) => v.economyLeagues.map((l) => l.name).filter((n) => !/^(HC|Hardcore)\b/.test(n)), last: "Standard" };
const SOURCES = [
  { realm: "official", game: "poe1", url: "https://poe.ninja/poe1/api/data/index-state", ...official },
  { realm: "official", game: "poe2", url: "https://poe.ninja/poe2/api/data/index-state", ...official },
  { realm: "tencent", game: "poe1", url: "https://poe.game.qq.com/api/trade/data/leagues", ...tencent },
  { realm: "tencent", game: "poe2", url: "https://poe.game.qq.com/api/trade2/data/leagues", ...tencent },
];

const kept = JSON.parse(readFileSync(OUT, "utf8"));
const failed = [];
for (const { realm, game, url, pick, last } of SOURCES) {
  try {
    const got = await fetch(url, { signal: AbortSignal.timeout(20_000) });
    if (!got.ok) throw new Error(`HTTP ${got.status}`);
    // the current ones, then the permanent one; what is listed after it is older
    const list = pick(await got.json());
    if (!list.includes(last)) throw new Error(`no ${last} in ${list.join(", ") || "an empty list"}`);
    kept.leagues[realm][game] = list.slice(0, list.indexOf(last) + 1);
  } catch (e) {
    failed.push(`${realm} ${game}: ${e.message}`);
  }
}
if (!failed.length) kept.checked = new Date().toISOString().slice(0, 10);
writeFileSync(OUT, `${JSON.stringify(kept, null, 2)}\n`);
for (const r of ["official", "tencent"]) for (const g of ["poe1", "poe2"]) console.log(r, g, kept.leagues[r][g].join(", "));
if (failed.length) {
  console.error(`kept as read on ${kept.checked}: ${failed.join("; ")}`);
  process.exit(1);
}
