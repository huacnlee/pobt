// POBT for the web, as a static site in <out>:
//
//   POB_DIR=… POB2_DIR=… bun web/build.mjs <out> [--app-only]
//
// The app: the desktop app's own sources beside web/app, which gives the page's `pobt/native` and host, packaged by
// `nsh package --target web`. Then what web/pack.mjs makes of Path of Building, in <out>/pob (`--app-only` leaves
// Path of Building's files and pictures there as they are). web/README.md says what has to be built before.
import { execFileSync } from "node:child_process";
import { cpSync, existsSync, mkdirSync, readdirSync, readFileSync, rmSync, writeFileSync } from "node:fs";
import { join, resolve } from "node:path";
import { fileURLToPath } from "node:url";

const root = fileURLToPath(new URL("..", import.meta.url));
const args = process.argv.slice(2);
const appOnly = args.includes("--app-only");
const out = args.find((a) => !a.startsWith("--"));
if (!out) throw new Error("usage: bun web/build.mjs <out> [--app-only]");

// it is cleared below: only a folder that is empty, or a site made here before
if (existsSync(out) && readdirSync(out).some((f) => f !== "pob") && !existsSync(join(out, "manifest.webmanifest"))) throw new Error(`${out} holds something else`);

execFileSync(process.execPath, [join(root, "web/pack.mjs"), join(out, "pob"), ...(appOnly ? ["code"] : [])], { stdio: "inherit" });

/** Not copied: `bun test src/…` would run the copies' too. */
const TESTS = /[\\/](test|testdata)$|\.(test|spec|fixture)\.tsx?$/;
const app = join(root, "target/web-app");
for (const d of ["src", "web", "assets", "locales"]) rmSync(join(app, d), { recursive: true, force: true });
mkdirSync(app, { recursive: true });
for (const d of ["src", "assets", "locales", "theme.json", "icon.png"]) cpSync(join(root, d), join(app, d), { recursive: true, filter: (f) => !TESTS.test(f) });
cpSync(join(root, "web/app"), join(app, "web/app"), { recursive: true });
writeFileSync(join(app, "App.tsx"), 'import "./web/app/App";\n');

const PICTURES = ["repoe-fork.github.io"];
const BUILD_SITES = [...new Set(["poe1", "poe2"].flatMap((g) => JSON.parse(readFileSync(join(out, "pob", g, "index.json"), "utf8")).sites))];
const own = JSON.parse(readFileSync(join(root, "nsh.json"), "utf8"));
const { name, id, icon, version, build, appearance, theme, dependencies } = own;
const nsh = {
  name, id, icon, version, build, appearance, theme, dependencies,
  resolve: { alias: { "pobt/native": "./web/app/native.ts" } },
  // the pictures of items and gems (host.js), and the sites whose builds open by their links (Path of Building's list)
  web: { host: "./web/app/host.js", connect: PICTURES },
  capabilities: { clipboard: true, openUrl: own.capabilities.openUrl, network: { hosts: BUILD_SITES.concat("nsmetry.huacnlee-account.workers.dev") } },
};
writeFileSync(join(app, "nsh.json"), `${JSON.stringify(nsh, null, 2)}\n`);

execFileSync("nsh", ["package", "App.tsx", "--target", "web"], { cwd: app, stdio: "inherit" });
const site = join(app, ".nsh/out", name);
if (!existsSync(join(site, "index.html"))) throw new Error(`no page in ${site}`);
mkdirSync(out, { recursive: true });
// the last build's, but for what pack.mjs made
for (const f of readdirSync(out)) if (f !== "pob") rmSync(join(out, f), { recursive: true });
cpSync(site, resolve(out), { recursive: true });
