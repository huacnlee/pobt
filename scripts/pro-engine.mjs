// Whether the POBT Pro package published for a version runs on the POBT this release packages. Both carry compiled code:
// one made for the other engine (nshs, QuickJS), or by another NSH build, is not for this app.
//
//   node scripts/pro-engine.mjs <nshs|quickjs> "$(nsh --version)" <engine.json>
//
// <engine.json> is the one POBT Pro's release puts on `pro-v<version>`: {"engine": "nshs", "nsh": "nsh 0.12.0 (c47aa1b
// nightly 2026-12-31)", "commit": "c47aa1b"}. Packages from before it (0.17.0 and earlier) have none and are QuickJS's.
// Prints what it found; exits 1 when they differ, with what to do.
import { existsSync, readFileSync } from "node:fs";

/** The commit in `nsh --version`'s answer: "nsh 0.12.0 (c47aa1b nightly 2026-12-31)". */
export const commitOf = (version) => /\(([0-9a-f]{7,40})\b/.exec(version)?.[1] ?? null;

const same = (a, b) => !!a && !!b && (a.startsWith(b) || b.startsWith(a));

/** Why the package is not for this POBT, or null when it is. */
export function mismatch(engine, nsh, pro) {
  const commit = commitOf(nsh);
  if (!commit) return `this release's NSH does not say its commit ("${nsh}")`;
  if (!pro) return `it has no engine.json, so it was made for QuickJS or by an older release of POBT Pro; this release packages with ${engine}, NSH ${commit}`;
  if (pro.engine !== engine) return `it was made for ${pro.engine}, this release packages with ${engine}`;
  if (!same(pro.commit, commit)) return `it was made by NSH ${pro.commit}, this release packages with NSH ${commit}`;
  return null;
}

if (process.argv[1]?.endsWith("pro-engine.mjs")) {
  const [engine, nsh, file] = process.argv.slice(2);
  const pro = file && existsSync(file) ? JSON.parse(readFileSync(file, "utf8")) : null;
  const why = mismatch(engine, nsh, pro);
  if (why) {
    console.log(`The published POBT Pro package does not match: ${why}. Publish POBT Pro for this version again, as its next iteration, with NSH's nightly of today, then run all the jobs of this release again the same day (CONTRIBUTING.md, Releasing)`);
    process.exit(1);
  }
  console.log(`POBT Pro's package matches: ${engine}, ${nsh}`);
}
