// The golden builds (ext/pobt-native/tests/golden.rs): the corpus opened on the Path of Building in POB_DIR (Path of
// Exile 1) and POB2_DIR (Path of Exile 2), compared with the numbers kept in ext/pobt-native/tests/golden/<game>.json;
// `accept` writes those anew from this run. A game without its folder is skipped. The report of a run that differs is
// in the cargo target's tmp/golden/<game>.txt.
//
//   bun scripts/golden.mjs [check|accept] [poe1|poe2]
//   bun scripts/golden.mjs version <poe1|poe2>   # the POB a baseline was made on, as fetch-pob.mjs takes it (for CI)
import { readFileSync } from "node:fs";
import { join } from "node:path";

const args = process.argv.slice(2);
const mode = ["check", "accept", "version"].includes(args[0]) ? args.shift() : "check";
const game = args[0];
if ((game && game !== "poe1" && game !== "poe2") || (mode === "version" && !game)) {
  console.error("usage: bun scripts/golden.mjs [check|accept] [poe1|poe2]\n       bun scripts/golden.mjs version <poe1|poe2>");
  process.exit(2);
}
const native = join(import.meta.dir, "..", "ext", "pobt-native");

if (mode === "version") {
  const { pob } = JSON.parse(readFileSync(join(native, "tests", "golden", `${game}.json`), "utf8"));
  console.log(pob.fetched ?? `v${pob.version}`);
  process.exit(0);
}

const env = { ...process.env };
if (game) env.GOLDEN_GAME = game;
if (mode === "accept") env.GOLDEN_ACCEPT = "1";
else delete env.GOLDEN_ACCEPT;
const run = Bun.spawnSync(["cargo", "test", "--test", "golden", "--", "--nocapture"], {
  cwd: native,
  env,
  stdio: ["inherit", "inherit", "inherit"],
});
process.exit(run.exitCode ?? 1);
