// The page's worker: Path of Building of one game (`{ start: { base, game, pictures } }`), then an operation of its service a
// message (`{ id, op, args }`), answered in turn (`{ id, answer }`); how the loading goes comes as `{ status }`.
// What pack.mjs made is at `base` (`pictures`: the same as the app names it, for its screens to load); the builds POB saves are kept in the browser (IndexedDB).
import { Engine, Files } from "./engine.mjs";

const get = async (url) => {
  const r = await fetch(url);
  if (!r.ok) throw new Error(`${url}: ${r.status}`);
  return r;
};
const unzipped = async (url) => new Uint8Array(await new Response((await get(url)).body.pipeThrough(new DecompressionStream("deflate"))).arrayBuffer());

/** The files POB writes (its builds, "/pob/Builds/…", and its settings), of the game, kept in the browser. */
async function kept(game) {
  const db = await new Promise((done, failed) => {
    const r = indexedDB.open("pobt", 1);
    r.onupgradeneeded = () => r.result.createObjectStore("files");
    r.onsuccess = () => done(r.result);
    r.onerror = () => failed(r.error);
  });
  const store = (mode) => db.transaction("files", mode).objectStore("files");
  const own = IDBKeyRange.bound(`${game}/`, `${game}/\uffff`);
  const all = (r) => new Promise((done, failed) => ((r.onsuccess = () => done(r.result)), (r.onerror = () => failed(r.error))));
  const s = store("readonly");
  const [keys, values] = await Promise.all([all(s.getAllKeys(own)), all(s.getAll(own))]);
  return {
    files: keys.map((k, i) => [k.slice(game.length), values[i]]),
    changed(path, data) {
      const s = store("readwrite");
      if (data) s.put({ data, modified: Math.floor(Date.now() / 1000) }, game + path);
      else s.delete(game + path);
    },
  };
}

let engine;

async function start({ base, game, pictures }) {
  const at = `${base}${game}/`;
  const index = await (await get(`${at}index.json`)).json();
  const [module, lua, core, art, user] = await Promise.all([
    WebAssembly.compileStreaming(fetch(`${base}engine.wasm`)),
    get(`${base}lua.json`).then((r) => r.json()),
    unzipped(`${at}core.z`),
    unzipped(`${at}art.z`).then((d) => new TextDecoder().decode(d)),
    // a browser that keeps nothing (private browsing, storage refused): the builds last as long as the page
    kept(game).catch(() => ({ files: [], changed() {} })),
  ]);
  const files = new Files(user.changed);
  let offset = 0;
  for (const [path, size] of index.core) files.put(path, core.subarray(offset, (offset += size)));
  for (const [path, size, name] of index.files) {
    // read as POB opens it, and its Lua waits: only a request that blocks will do
    const data = () => {
      const r = new XMLHttpRequest();
      r.open("GET", `${at}files/${name}`, false);
      r.responseType = "arraybuffer";
      r.send();
      if (r.status !== 200) throw new Error(`${path}: ${r.status}`);
      return engine.inflate(new Uint8Array(r.response));
    };
    Object.defineProperty(data, "length", { value: size });
    files.put(path, data);
  }
  // pictures are the page's to load: POB only looks whether they are there
  for (const path of index.pictures) files.put(path, new Uint8Array());
  for (const [path, f] of user.files) files.put(path, f.data, f.modified);
  engine = new Engine(module, files, (line) => console.debug(line));
  const init = JSON.parse(engine.boot(lua, art, `${pictures}${game}/art/`));
  if (init.err) throw new Error(init.err);
  return init.ok.version;
}

const status = (state, error = "", version = "") => postMessage({ status: { state, error, version } });
let ready;

onmessage = async ({ data }) => {
  if (data.start) {
    status("loading");
    ready = start(data.start);
    ready.then((version) => status("ready", "", version), (e) => status("failed", String(e?.message ?? e)));
    return;
  }
  let answer;
  try {
    await ready;
    answer = engine.request(data.op, data.args);
  } catch (e) {
    answer = JSON.stringify({ err: String(e?.message ?? e) });
  }
  postMessage({ id: data.id, answer });
};
