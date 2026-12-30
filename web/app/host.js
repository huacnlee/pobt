// The page's side of POBT on the web (nsh.json `web.host`), ready before the app runs: Path of Building in a worker
// (web/engine/worker.mjs), the dictionary (web/words), pictures. The app's `pobt/native` (native.ts) finds it as
// `parent.__pobt`: the app runs in a frame of this page's own. What web/pack.mjs made is at `pob/` beside the page.

const base = new URL("pob/", document.baseURI).href;

const unzipped = async (url) => {
  const r = await fetch(url);
  if (!r.ok) throw new Error(`${url}: ${r.status}`);
  return new Uint8Array(await new Response(r.body.pipeThrough(new DecompressionStream("deflate"))).arrayBuffer());
};

/** Path of Building: one game's at a time, each in a worker of its own. */
function service() {
  const idle = { state: "idle", error: "", version: "" };
  let running = null;
  let status = idle;
  let next = 1;
  const stop = () => {
    running?.worker.terminate();
    for (const { failed } of running?.asked.values() ?? []) failed(new Error("Path of Building was stopped"));
    running = null;
    status = idle;
  };
  return {
    start(game) {
      if (running?.game === game && status.state !== "failed") return "";
      stop();
      const worker = new Worker(`${base}worker.mjs`, { type: "module" });
      const own = (running = { game, worker, asked: new Map() });
      status = { ...idle, state: "loading" };
      worker.onmessage = ({ data }) => {
        if (running !== own) return;
        if (data.status) status = data.status;
        else {
          own.asked.get(data.id)?.done(data.answer);
          own.asked.delete(data.id);
        }
      };
      worker.onerror = (e) => {
        if (running === own) status = { ...idle, state: "failed", error: e.message || "the worker could not start" };
      };
      // the app loads pictures of its own site by their path in it
      worker.postMessage({ start: { base, game, pictures: "pob/" } });
      return "";
    },
    status: () => status,
    request(op, args) {
      // a build saved is there to stay: not to be cleared when the disk fills up
      if (op === "save") void navigator.storage?.persist?.();
      if (!running) return Promise.reject(new Error("Path of Building does not run"));
      const { asked, worker } = running;
      return new Promise((done, failed) => {
        const id = next++;
        asked.set(id, { done, failed });
        worker.postMessage({ id, op, args });
      });
    },
  };
}

/** The dictionary: each language's files downloaded once, when it is first used. */
async function dictionary() {
  const { Words } = await import(`${base}words.mjs`);
  const words = new Words(await WebAssembly.compileStreaming(fetch(`${base}words.wasm`)));
  const given = new Map();
  return {
    ask: (op, ...args) => words.ask(op, ...args),
    need(language) {
      if (!language) return Promise.resolve();
      let p = given.get(language);
      if (!p) {
        p = unzipped(`${base}trs/${language}.z`).then((data) => {
          const end = data.indexOf(10);
          let at = end + 1;
          for (const [path, size] of JSON.parse(new TextDecoder().decode(data.subarray(0, end)))) words.give(path, data.subarray(at, (at += size)));
        });
        p.catch(() => given.delete(language));
        given.set(language, p);
      }
      return p;
    },
  };
}

const draw = (w, h) => {
  const canvas = new OffscreenCanvas(w, h);
  return [canvas, canvas.getContext("2d")];
};
const address = async (canvas) => URL.createObjectURL(await canvas.convertToBlob({ type: "image/png" }));

/** The pictures of items and gems, by RePoE's names (ext/pobt-native/src/art.rs) and from its export: the official
 * site's CDN lets no other page read them. */
function pictures() {
  const SITE = { poe1: "https://repoe-fork.github.io/", poe2: "https://repoe-fork.github.io/poe2/" };
  const names = {};
  const loading = {};
  const sizes = new Map();
  const made = new Map();
  // art.rs `framed`: of three frames side by side, an active gem's is the last; a flask's glass goes over its liquid
  async function framed(url) {
    const r = await fetch(url);
    if (!r.ok) return "";
    const img = await createImageBitmap(await r.blob());
    const { width: w, height: h } = img;
    const flask = url.includes("/Flasks/");
    // RePoE's strips have a pixel between their frames
    const fw = Math.floor(w / 3);
    const near = (a, b) => Math.abs(a - b) <= 2;
    const strip = url.includes("/Gems/") ? near(fw, h) : flask && near(fw * 2, h);
    const [canvas, c] = draw(strip ? fw : w, h);
    c.drawImage(img, strip ? fw - w : 0, 0);
    if (strip && flask) c.drawImage(img, 0, 0, fw, h, 0, 0, fw, h);
    const uri = await address(canvas);
    sizes.set(uri, [canvas.width, canvas.height]);
    return uri;
  }
  return {
    load(game) {
      loading[game] ??= unzipped(`${base}${game}/names.z`).then(
        (d) => ((names[game] = JSON.parse(new TextDecoder().decode(d))), true),
        () => ((loading[game] = undefined), false),
      );
      return loading[game];
    },
    urls(game, list) {
      const n = names[game];
      if (!n) return list.map(() => "");
      return list.map(([name, of, unique, id]) => {
        const art = (id && n.ids[id]) || (unique && n.uniques[name]) || (of ? n.bases[of] : (n.bases[name] ?? n.bases[`${name} Support`]));
        return art ? `${SITE[game]}${art}.png` : "";
      });
    },
    picture(url) {
      let p = made.get(url);
      if (!p) {
        p = framed(url).catch(() => "");
        p.then((uri) => uri || made.delete(url));
        made.set(url, p);
      }
      return p;
    },
    size: (uri) => sizes.get(uri) ?? [0, 0],
  };
}

/** Parts of images multiplied by a colour each (images.rs `tinted`), packed into pages. */
async function tint(cells) {
  const SIDE = 2048;
  const images = new Map();
  await Promise.all([...new Set(cells.map((c) => c[0]))].map(async (url) => {
    const r = await fetch(url).catch(() => null);
    if (r?.ok) images.set(url, await createImageBitmap(await r.blob()));
  }));
  const pages = [];
  let x = 0;
  let y = 0;
  let row = 0;
  const out = cells.map(([url, sx, sy, w, h]) => {
    const img = images.get(url);
    if (!img || w > SIDE || h > SIDE) return null;
    if (x + w > SIDE) [x, y, row] = [0, y + row + 2, 0];
    if (!pages.length || y + h > SIDE) {
      pages.push(draw(SIDE, SIDE));
      [x, y, row] = [0, 0, 0];
    }
    pages.at(-1)[1].drawImage(img, sx, sy, w, h, x, y, w, h);
    const cell = [pages.length, x, y, w, h];
    x += w + 2;
    row = Math.max(row, h);
    return cell;
  });
  // each pixel's colour multiplied and its alpha kept: a canvas's own multiply lets the colour into what is see-through
  pages.forEach(([, c], i) => {
    const data = c.getImageData(0, 0, SIDE, SIDE);
    out.forEach((cell, n) => {
      if (cell?.[0] !== i + 1) return;
      const [, left, top, w, h] = cell;
      const m = [16, 8, 0].map((bits) => ((cells[n][5] >> bits) & 255) / 255);
      for (let v = top; v < top + h; v++)
        for (let at = (v * SIDE + left) * 4, end = at + w * 4; at < end; at += 4) for (let k = 0; k < 3; k++) data.data[at + k] *= m[k];
    });
    c.putImageData(data, 0, 0);
  });
  return { pages: await Promise.all(pages.map(async ([canvas]) => ({ uri: await address(canvas) }))), cells: out };
}

/** The builds open in the editor (open.ts), of each game, kept in the browser. */
function opened() {
  const db = new Promise((done, failed) => {
    const r = indexedDB.open("pobt-open", 1);
    r.onupgradeneeded = () => r.result.createObjectStore("games");
    r.onsuccess = () => done(r.result);
    r.onerror = () => failed(r.error);
  });
  // a browser that keeps nothing: they last as long as the page
  db.catch(() => {});
  const ask = async (mode, of) => {
    const r = of((await db).transaction("games", mode).objectStore("games"));
    return new Promise((done, failed) => ((r.onsuccess = () => done(r.result)), (r.onerror = () => failed(r.error))));
  };
  return {
    keep: (game, json) => ask("readwrite", (s) => s.put(json, game)).then(() => {}, () => {}),
    kept: (game) => ask("readonly", (s) => s.get(game)).then((json) => json ?? "", () => ""),
  };
}

// a link's build (src/on-web.ts) is taken out of the address, so loading the page again does not open it again
let link = location.hash ? location.href : "";
if (/^#poe[12]\//.test(location.hash)) history.replaceState(null, "", location.pathname + location.search);

export async function createHost() {
  globalThis.__pobt = {
    service: service(),
    words: await dictionary(),
    pictures: pictures(),
    tint,
    opened: opened(),
    samples: (game) => fetch(`${base}samples/${game}.json`).then((r) => (r.ok ? r.text() : Promise.reject(new Error(`samples: ${r.status}`)))),
    address: () => location.origin + location.pathname,
    link() {
      const now = link;
      link = "";
      return now;
    },
  };
  return {
    call(name) {
      throw new Error(`no host function ${name}`);
    },
  };
}
