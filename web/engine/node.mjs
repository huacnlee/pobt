// The engine under Node, on a Path of Building folder: `boot(dir)`. For the tests and by hand:
// `node web/engine/node.mjs <POB folder> [build.xml]` opens a build and prints its sidebar.
import { existsSync, readdirSync, readFileSync, statSync } from "node:fs";
import { join } from "node:path";
import { fileURLToPath } from "node:url";
import { plain } from "./compat.mjs";
import { Engine, Files } from "./engine.mjs";

const here = fileURLToPath(new URL(".", import.meta.url));
const native = join(here, "../../ext/pobt-native/src");
const read = (p) => readFileSync(p, "utf8");

/** The app's Lua, the modules in the order host/service.rs names them. */
export function sources() {
  const service = read(join(native, "host/service.rs"));
  const names = [...service.matchAll(/^    \("(\w+)", include_str!\("\.\.\/service\/\w+\.lua"\)\),$/gm)].map((m) => m[1]);
  return {
    web: read(join(here, "web.lua")),
    boot: read(join(here, "boot.lua")),
    stand_ins: read(join(native, "modules.lua")),
    prelude: read(join(native, "prelude.lua")),
    service: read(join(native, "service.lua")),
    modules: names.map((n) => [n, read(join(native, `service/${n}.lua`))]),
  };
}

export function folder(dir, files = new Files()) {
  const walk = (d, to) => {
    for (const e of readdirSync(d, { withFileTypes: true })) {
      const p = join(d, e.name);
      if (e.isDirectory()) {
        if (!["Builds", "Update", "SimpleGraphic"].includes(e.name)) walk(p, `${to}/${e.name}`);
      } else if (e.name !== "Settings.xml" && !/\.(dll|exe|ini)$/i.test(e.name)) {
        const lua = p.endsWith(".lua") && !/\/(Data|TreeData)\//.test(`${to}/`);
        const data = () => (lua ? new Uint8Array(Buffer.from(plain(readFileSync(p, "latin1"), e.name), "latin1")) : new Uint8Array(readFileSync(p)));
        Object.defineProperty(data, "length", { value: statSync(p).size });
        files.put(`${to}/${e.name}`, data);
      }
    }
  };
  walk(dir, "/pob");
  return files;
}

export function boot(dir, log) {
  const wasm = process.env.POBT_ENGINE ?? join(here, "../../target/web-engine/engine.wasm");
  const files = folder(dir);
  const engine = new Engine(new WebAssembly.Module(readFileSync(wasm)), files, log);
  return { engine, init: engine.boot(sources()) };
}

if (process.argv[1] && fileURLToPath(import.meta.url) === process.argv[1] && existsSync(process.argv[2] ?? "")) {
  const t = performance.now();
  const { engine, init } = boot(process.argv[2], (s) => console.error("  |", s));
  console.log(`booted in ${Math.round(performance.now() - t)} ms, ${engine.x.memory.buffer.byteLength >> 20} MB`, init.slice(0, 300));
  const time = (op, args) => {
    const t = performance.now();
    const r = engine.request(op, JSON.stringify(args ?? {}));
    console.log(`${op}: ${Math.round(performance.now() - t)} ms`, r.slice(0, 600));
  };
  time("open", { xml: process.argv[3] ? read(process.argv[3]) : undefined, name: "test" });
  time("sidebar");
}
