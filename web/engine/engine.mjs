// Path of Building with no window on the page's Lua (engine.c): the web's host/service.rs. The app's own Lua
// (prelude.lua, service.lua and its modules) runs as it is in the desktop app; files are kept in memory here. Used by the
// page's worker, and by Node for the tests.

const text = new TextEncoder();
const string = new TextDecoder();

/** The files POB reads and writes, by their whole path ("/pob/Launch.lua"). */
export class Files {
  constructor(changed) {
    this.files = new Map();
    this.dirs = new Set(["/pob", "/user"]);
    /** Told of a file POB writes (`data`) or removes (null). */
    this.changed = changed ?? (() => {});
  }
  static whole(path) {
    const out = [];
    for (const part of path.replaceAll("\\", "/").split("/")) {
      if (part === "..") out.pop();
      else if (part && part !== ".") out.push(part);
    }
    return `/${out.join("/")}`;
  }
  put(path, data, modified = 0) {
    path = Files.whole(path);
    this.files.set(path, { data, modified });
    this.mkdir(path.slice(0, path.lastIndexOf("/")));
  }
  read(path) {
    const f = this.files.get(Files.whole(path));
    return typeof f?.data === "function" ? f.data() : f?.data;
  }
  mkdir(path) {
    path = Files.whole(path);
    while (path.length > 1 && !this.dirs.has(path)) {
      this.dirs.add(path);
      path = path.slice(0, path.lastIndexOf("/")) || "/";
    }
    return true;
  }
  write(path, data) {
    path = Files.whole(path);
    this.put(path, data, Math.floor(Date.now() / 1000));
    this.changed(path, data);
    return true;
  }
  remove(path) {
    path = Files.whole(path);
    if (this.files.delete(path)) {
      this.changed(path, null);
      return true;
    }
    if (!this.dirs.delete(path)) return false;
    for (const f of [...this.files.keys()]) if (f.startsWith(`${path}/`)) this.remove(f);
    for (const d of [...this.dirs]) if (d.startsWith(`${path}/`)) this.dirs.delete(d);
    return true;
  }
  rename(from, to) {
    from = Files.whole(from);
    to = Files.whole(to);
    const f = this.files.get(from);
    if (f) {
      this.write(to, typeof f.data === "function" ? f.data() : f.data);
      return this.remove(from);
    }
    if (!this.dirs.has(from)) return false;
    this.mkdir(to);
    for (const path of [...this.files.keys()]) if (path.startsWith(`${from}/`)) this.rename(path, to + path.slice(from.length));
    return this.remove(from) || true;
  }
  /** The entries `spec` ("Builds/*.xml") matches, a line each: name, size, modified. */
  list(spec, dirs) {
    spec = Files.whole(spec);
    const cut = spec.lastIndexOf("/");
    const dir = spec.slice(0, cut + 1);
    const name = new RegExp(`^${spec.slice(cut + 1).replace(/[.+^${}()|[\]\\]/g, "\\$&").replaceAll("*", ".*").replaceAll("?", ".")}$`, "i");
    const out = [];
    const take = (path, size, modified) => {
      if (!path.startsWith(dir) || path.indexOf("/", dir.length) >= 0 || path.length === dir.length) return;
      const n = path.slice(dir.length);
      if (name.test(n)) out.push(`${n}\t${size}\t${modified}\n`);
    };
    if (dirs) for (const d of this.dirs) take(d, 0, 0);
    else for (const [path, f] of this.files) take(path, f.data.length, f.modified);
    return out.sort().join("");
  }
}

export class Engine {
  /** `module`: engine.wasm compiled; `files`: POB's folder at /pob. */
  constructor(module, files, log = () => {}) {
    this.files = files;
    let taken = new Uint8Array();
    const str = (ptr, len) => string.decode(new Uint8Array(this.x.memory.buffer, ptr, len));
    const view = () => new DataView(this.x.memory.buffer);
    const give = (data) => ((taken = data), data.length);
    const start = performance.now();
    const pobt = {
      read: (p, n) => {
        const data = files.read(str(p, n));
        return data ? give(data) : -1;
      },
      take: (to) => {
        new Uint8Array(this.x.memory.buffer, to, taken.length).set(taken);
        taken = new Uint8Array();
      },
      write: (p, n, d, size) => +files.write(str(p, n), new Uint8Array(this.x.memory.buffer, d, size).slice()),
      remove: (p, n) => +files.remove(str(p, n)),
      rename: (a, n, b, m) => +files.rename(str(a, n), str(b, m)),
      list: (p, n, dirs) => give(text.encode(files.list(str(p, n), !!dirs))),
      mkdir: (p, n) => +files.mkdir(str(p, n)),
      now: () => performance.now() - start,
      log: (p, n) => log(str(p, n)),
    };
    // What Lua's os.time and os.clock ask of WASI; nothing else of it is used.
    const known = {
      clock_time_get: (id, _precision, out) => {
        const ms = id === 0 ? Date.now() : performance.now() - start;
        view().setBigUint64(out, BigInt(Math.round(ms * 1e6)), true);
        return 0;
      },
      environ_sizes_get: (count, size) => (view().setUint32(count, 0, true), view().setUint32(size, 0, true), 0),
      environ_get: () => 0,
      fd_prestat_get: () => 8,
      fd_write: (_fd, iovs, n, out) => {
        let size = 0;
        for (let i = 0; i < n; i++) size += view().getUint32(iovs + i * 8 + 4, true);
        view().setUint32(out, size, true);
        return 0;
      },
      proc_exit: (code) => {
        throw new Error(`the engine stopped (${code})`);
      },
    };
    const wasi = new Proxy(known, { get: (t, k) => t[k] ?? (() => 52) });
    const imports = { pobt, wasi_snapshot_preview1: {} };
    for (const i of WebAssembly.Module.imports(module)) if (i.module !== "pobt") (imports[i.module] ??= {})[i.name] = wasi[i.name];
    this.x = new WebAssembly.Instance(module, imports).exports;
    this.x._initialize?.();
    if (!this.x.open()) throw new Error("cannot create a Lua state");
  }

  /** Calls `f` with the pointers and lengths of `args`, bytes copied into the engine for the call. */
  #with(args, f) {
    const at = args.map((a) => {
      const data = typeof a === "string" ? text.encode(a) : a;
      const p = this.x.alloc(data.length + 1);
      const to = new Uint8Array(this.x.memory.buffer, p, data.length + 1);
      to.set(data);
      to[data.length] = 0;
      return [p, data.length];
    });
    const bad = f(...at.flat());
    for (const [p] of at) this.x.release(p);
    const p = this.x.text();
    const out = p ? string.decode(new Uint8Array(this.x.memory.buffer, p, this.x.length())) : "";
    if (bad) throw new Error(out);
    return out;
  }

  /** `data` (zlib or gzip) inflated, at once: also while Lua runs (a file it opens). */
  inflate(data) {
    const p = this.x.alloc(data.length);
    new Uint8Array(this.x.memory.buffer, p, data.length).set(data);
    const at = this.x.inflate(p, data.length);
    this.x.release(p);
    if (!at) throw new Error("a file is not whole");
    const out = new Uint8Array(this.x.memory.buffer, at + 8, new DataView(this.x.memory.buffer).getUint32(at, true)).slice();
    this.x.release(at);
    return out;
  }

  /** Runs a chunk of Lua; what it returns, as text. */
  run(code, name) {
    return this.#with([code, `@${name}`], (c, n, at) => this.x.run(c, n, at));
  }

  call(name, a = "", b = "") {
    return this.#with([name, a, b], (...p) => this.x.call(...p));
  }

  /** Boots Path of Building and the app's service on it, as host/service.rs `boot` does; `init`'s answer.
   * `lua`: web.lua, boot.lua, prelude.lua, modules.lua, service.lua and `modules`, [name, source] in their order;
   * `art`: the index of the tree's pictures (pack.mjs), `pictures` the address they are at. */
  boot(lua, art, pictures) {
    this.run(lua.web, "pobt/web.lua");
    if (art) this.call("__web_art", art, pictures);
    this.run(lua.boot, "pobt/boot.lua");
    this.call("__web_modules", lua.stand_ins);
    this.run(lua.prelude, "pobt/prelude.lua");
    this.call("__web_launch");
    this.call("__web_service", lua.service);
    for (const [name, code] of lua.modules) this.call("__web_register", name, code);
    return this.request("init", "{}");
  }

  /** One operation of the service: its answer as JSON `{ ok }` or `{ err }`. */
  request(op, args) {
    try {
      return this.call("__web_request", op, args);
    } catch (e) {
      return JSON.stringify({ err: String(e.message ?? e) });
    }
  }
}
