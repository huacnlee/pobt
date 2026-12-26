// Writes src/market/data/stash-poe1.json and stash-poe2.json: the special stash tabs of each game (Currency, Essence,
// Fragment…), where each of their slots stands, how large and how framed, and the item it holds (its English name and
// its picture's path). They are the game's own tables (`<tab>StashTabLayout`, BaseItemTypes, ItemVisualIdentity), read
// from Grinding Gear Games' patch servers with pathofexile-dat (its bundles, MIT), which Bun installs on its own. Run
// again when a league comes out:
//   bun scripts/stash-layouts.mjs
// The patch server's bundles are kept in the cache folder (the system's temp folder by default): --cache <dir>.
//
// A file is `{ version, names, tabs: [{ id, width, height, pages?: [id], slots }] }`: `names` by the English,
// `{ "zh-rTW", "ko-KR", "zh-rCN"? }` (as trs/ names the languages; no `zh-rCN`: Tencent's name is not known); a slot `{ x, y, s, w, h, f?, n?, i?, p?,
// o? }`: its place and its cell's size in the tab's own units, its cells across and down, its frame (the game's
// StashTabInventorySlotStyle: 1 generic, 2 fancy, 3 epic; none: plain), its item's name and picture (none: a slot for
// anything), its page (an index in `pages`; none: on every page), and 1 when the game shows the slot only while it
// holds something, or something else stands there: the app lists those apart.
import { existsSync, mkdirSync, readFileSync, writeFileSync } from "fs";
import { tmpdir } from "os";
import { join } from "path";
import { fileURLToPath } from "url";
import { FileLoader } from "pathofexile-dat/bundles.js";

const VERSIONS = "https://poe-versions.obsoleet.org";
const SCHEMA = "https://github.com/poe-tool-dev/dat-schema/releases/download/latest/schema.min.json";
const OUT = fileURLToPath(new URL("../src/market/data/", import.meta.url));

/** The base items of Tencent's Path of Exile 2 client, its Chinese by the English, where it has one of the name. */
const clientNames = new Map();
for (const line of readFileSync(new URL("../trs/zh-rCN/tencent-poe2/art/client.csv", import.meta.url), "utf8").split(/\r?\n/)) {
  const [, , en, zh] = [...line.matchAll(/"((?:[^"]|"")*)"/g)].map((m) => m[1].replaceAll('""', '"').trim());
  if (en && zh) clientNames.set(en, clientNames.has(en) && clientNames.get(en) !== zh ? null : zh);
}

// Tencent's and Garena's trade sites are for browsers.
const BROWSER = "Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/120.0 Safari/537.36";

const at = process.argv.indexOf("--cache");
const cacheRoot = at >= 0 ? process.argv[at + 1] : join(tmpdir(), "pobt-cdn");

async function get(url) {
  const res = await fetch(url);
  if (!res.ok) throw new Error(`${url}: HTTP ${res.status}`);
  return res;
}

const versions = await (await get(VERSIONS)).json();
const schema = await (await get(SCHEMA)).json();

// A column's size in a row of a .datc64, and the key of a row that is none.
const SIZE = { bool: 1, u8: 1, u16: 2, i16: 2, u32: 4, i32: 4, f32: 4, enumrow: 4, string: 8, row: 8, foreignrow: 16, u64: 8, i64: 8, array: 8 };
const NONE = 0xfefefefefefefefen;

/** What reads a game's tables: each a list of rows by column; a column the schema has no name for is `?<its place>`. */
async function reader(game) {
  const version = game === 1 ? versions.poe : versions.poe2;
  const cache = join(cacheRoot, version);
  mkdirSync(cache, { recursive: true });
  const loader = await FileLoader.create({
    fetchFile: async (name) => {
      const file = join(cache, name.replaceAll("/", "_"));
      if (existsSync(file)) return readFileSync(file);
      const data = Buffer.from(await (await get(`https://${game === 1 ? "patch" : "patch-poe2"}.poecdn.com/${version}/Bundles2/${name}`)).arrayBuffer());
      writeFileSync(file, data);
      return data;
    },
  });
  const table = async (name, language) => {
    const file = Buffer.from(await loader.getFileContents(`Data/${game === 2 ? "Balance/" : ""}${language ? `${language}/` : ""}${name}.datc64`));
    const rows = file.readUInt32LE(0);
    const data = file.indexOf(Buffer.from("bbbbbbbbbbbbbbbb", "hex"), 4);
    const width = (data - 4) / rows;
    const { columns } = schema.tables.find((t) => t.name === name && t.validFor & game);
    const size = columns.reduce((sum, c) => sum + (c.array ? 16 : SIZE[c.type]), 0);
    if (size !== width) throw new Error(`Path of Exile ${game}'s ${name}: the schema's rows are ${size} bytes, the file's ${width}`);
    const key = (p) => {
      const v = file.readBigUInt64LE(p);
      return v === NONE ? null : Number(v);
    };
    const text = (o) => {
      let end = data + o;
      while (end + 1 < file.length && (file[end] || file[end + 1])) end += 2;
      return file.toString("utf16le", data + o, end);
    };
    const value = (type, p) => {
      if (type === "string") return text(key(p));
      if (type === "bool") return file[p] === 1;
      if (type === "row" || type === "foreignrow") return key(p);
      return SIZE[type] === 4 ? file.readInt32LE(p) : null;
    };
    return Array.from({ length: rows }, (_, i) => {
      let p = 4 + i * width;
      return Object.fromEntries(
        columns.map((c, k) => {
          const o = p;
          p += c.array ? 16 : SIZE[c.type];
          const list = c.array && Array.from({ length: key(o) }, (_, j) => value(c.type, data + key(o + 8) + j * SIZE[c.type]));
          return [c.name ?? `?${k}`, list || (c.array ? [] : value(c.type, o))];
        }),
      );
    });
  };
  return { version, table };
}

// The tabs of each game, in the order the app lists them. `slot` reads a row: the schema's names of some tables are of
// other columns (its Expedition's `Tab` is the cell's size, its Breach's have none), so each says which it takes, and
// `check` below that what they give is a layout. `s` null: the table has no size (`cell` below).
const usual = (r) => ({ x: r.XOffset, y: r.YOffset, s: r.SlotSize ?? null, w: r.Width, h: r.Height, f: r.SlotStyle, item: r.StoredItem });
const shown = (r) => ({ ...usual(r), hidden: r.ShowIfEmpty === false });
const TABS = {
  2: [
    ["currency", "CurrencyStashTabLayout", shown],
    ["essence", "EssenceStashTabLayout", shown],
    ["socketable", "SocketableStashTabLayout", (r) => ({ ...shown(r), page: r.SubGroup }), ["runes", "kalguuranRunes", "soulCores", "idols", "ancientAugments"]],
    ["ritual", "RitualStashTabLayout", shown],
    ["breach", "BreachStashTabLayout", (r) => ({ x: r["?2"], y: r["?3"], s: r["?4"], w: r["?7"], h: r["?8"], f: r.SlotStyle, item: r.BaseItemType, hidden: r["?9"] })],
    ["delirium", "DeliriumStashTabLayout", shown],
    ["abyss", "AbyssStashTabLayout", (r) => ({ ...usual(r), hidden: r.HideIfEmpty })],
    ["expedition", "ExpeditionStashTabLayout", (r) => ({ ...usual(r), s: r.Tab, item: r.BaseItemType, hidden: r.HideIfEmpty })],
    ["fragment", "FragmentStashTabLayout", (r) => ({ ...usual(r), s: r.Tab, item: r.BaseItemType, hidden: r.HideIfEmpty })],
  ],
  1: [
    // group 3: the crafting slot and those for anything, on every page
    ["currency", "CurrencyStashTabLayout", (r) => ({ ...shown(r), page: r.SlotGroup === 3 ? undefined : r.SlotGroup }), ["general", "atlas", "league"]],
    // `?12` in the scarabs' page: a scarab the game no longer has, on the page it opens apart ("Show Deprecated Scarabs")
    ["fragment", "FragmentStashTabLayout", (r) => (r.Tab === 2 && r["?12"] ? null : { ...usual(r), item: r.StoredItems, hidden: r.HideIfEmpty, page: r.Tab }), ["general", "breach", "scarab", "eldritch", "allflame", "threads"]],
    ["essence", "EssenceStashTabLayout", shown],
    ["delirium", "DeliriumStashTabLayout", usual],
    ["blight", "BlightStashTabLayout", usual],
    ["delve", "DelveStashTabLayout", usual],
    ["catalyst", "MetamorphosisStashTabLayout", usual],
  ],
};

/** What a trade site's exchange trades, its words by their ids. */
async function traded(host, game) {
  const res = await fetch(`${host}/api/${game === 2 ? "trade2" : "trade"}/data/static`, { headers: { "user-agent": BROWSER } });
  if (!res.ok) throw new Error(`${host}: HTTP ${res.status}`);
  return new Map((await res.json()).result.flatMap((g) => g.entries.filter((e) => e.id && e.text && e.id !== "sep").map((e) => [e.id, e.text.trim()])));
}

/** A slot of so many cells is a list of maps or invitations rather than a slot: what it holds stands cell by cell. */
const LIST = 12;

/** The largest cell the slots of a page can have without one standing on another: what a cell measures where the table
 * does not say. */
function cell(slots) {
  const single = slots.filter((s) => !s.hidden && s.w === 1 && s.h === 1);
  return Math.min(...single.flatMap((a) => single.filter((b) => a !== b && a.page === b.page).map((b) => Math.max(Math.abs(a.x - b.x), Math.abs(a.y - b.y)))));
}

const covers = (a, b) => a.x < b.x + b.s * b.w - 2 && b.x < a.x + a.s * a.w - 2 && a.y < b.y + b.s * b.h - 2 && b.y < a.y + a.s * a.h - 2;

for (const game of [1, 2]) {
  const { version, table } = await reader(game);
  const [bases, art, taiwan, korea, tencentSite, garenaSite] = await Promise.all([
    table("BaseItemTypes"),
    table("ItemVisualIdentity"),
    table("BaseItemTypes", "Traditional Chinese"),
    table("BaseItemTypes", "Korean"),
    traded("https://poe.game.qq.com", game),
    traded("https://pathofexile.tw", game),
  ]);
  // Tencent's name by the Traditional Chinese one, where that is one item's alone
  const tencent = new Map();
  for (const [id, tw] of garenaSite) if (tencentSite.has(id)) tencent.set(tw, tencent.has(tw) && tencent.get(tw) !== tencentSite.get(id) ? null : tencentSite.get(id));
  const names = {};
  const tabs = [];
  for (const [id, name, read, pages] of TABS[game]) {
    let slots = (await table(name)).map(read).filter(Boolean);
    slots = slots.flatMap(({ item, ...slot }) => {
      const items = Array.isArray(item) ? item : item === null ? [] : [item];
      if (slot.w * slot.h >= LIST) return slot.x < 0 ? items.map((i) => ({ ...slot, w: 1, h: 1, item: i, hidden: true })) : items.map((i, n) => ({ ...slot, x: slot.x + (n % LIST) * slot.s, w: 1, h: 1, item: i }));
      if (slot.hidden && !items.length) return [];
      return [{ ...slot, item: items[0] }];
    });
    const size = slots.some((s) => s.s === null) ? cell(slots) : 0;
    for (const s of slots) s.s ??= size;
    // one of several cells (what is being crafted) as large as the slots around it leave room for
    if (size) for (const s of slots) while (s.w > 1 && slots.some((o) => o !== s && !o.hidden && covers(s, o))) s.s--;
    // two that stand in one place (a later league's over an earlier one's): the later is the one drawn
    slots.forEach((a, i) => {
      if (!a.hidden) a.hidden = slots.some((b, j) => j > i && !b.hidden && (a.page === undefined || b.page === undefined || a.page === b.page) && covers(a, b));
    });
    const drawn = slots.filter((s) => !s.hidden);
    if (slots.some((s) => s.item !== undefined && !bases[s.item]) || !drawn.some((s) => s.item !== undefined)) throw new Error(`Path of Exile ${game}'s ${name}: its items are not where they are read`);
    const width = Math.max(...drawn.map((s) => s.x + s.s * s.w));
    const height = Math.max(...drawn.map((s) => s.y + s.s * s.h));
    for (const s of slots) {
      const wrong = !(s.s >= 40 && s.s <= 90) || !(s.w >= 1 && s.w <= 4) || !(s.h >= 1 && s.h <= 4) || (pages && s.page !== undefined && !pages[s.page]);
      if (wrong || (!s.hidden && (s.x < 0 || s.y < 0 || s.x > 1000 || s.y > 1000))) throw new Error(`Path of Exile ${game}'s ${name}: not a slot, the columns read are others: ${JSON.stringify(s)}`);
    }
    tabs.push({
      id,
      width,
      height,
      ...(pages && { pages }),
      slots: slots.map((s) => {
        const base = s.item === undefined ? undefined : bases[s.item];
        if (base) {
          if (taiwan[s.item].Id !== base.Id || korea[s.item].Id !== base.Id) throw new Error(`Path of Exile ${game}'s BaseItemTypes: the languages' rows differ`);
          const en = base.Name.trim();
          const tw = taiwan[s.item].Name.trim();
          const cn = tencent.get(tw) || clientNames.get(en);
          names[en] ??= { "zh-rTW": tw, "ko-KR": korea[s.item].Name.trim(), ...(cn && { "zh-rCN": cn }) };
        }
        return {
          x: s.hidden ? 0 : s.x,
          y: s.hidden ? 0 : s.y,
          s: s.s,
          w: s.w,
          h: s.h,
          ...(s.f && { f: s.f }),
          ...(base && { n: base.Name.trim(), i: art[base.ItemVisualIdentity].DDSFile.replace(/\.dds$/i, "") }),
          ...(pages && s.page !== undefined && { p: s.page }),
          ...(s.hidden && { o: 1 }),
        };
      }),
    });
    const hidden = slots.filter((s) => s.hidden).map((s) => bases[s.item]?.Name);
    console.log(`${id}: ${slots.length} slots, ${width} × ${height}${size ? `, cells of ${size}` : ""}${hidden.length ? `; apart: ${hidden.join(", ")}` : ""}`);
  }
  const file = join(OUT, `stash-poe${game}.json`);
  writeFileSync(file, `{"version":"${version}","names":{\n${Object.keys(names).sort().map((n) => `${JSON.stringify(n)}:${JSON.stringify(names[n])}`).join(",\n")}\n},"tabs":[\n${tabs.map(({ slots, ...tab }) => `${JSON.stringify(tab).slice(0, -1)},"slots":[\n${slots.map((s) => JSON.stringify(s)).join(",\n")}\n]}`).join(",\n")}\n]}\n`);
  const without = Object.keys(names).filter((n) => !names[n]["zh-rCN"]);
  console.log(`Path of Exile ${game} ${version}: ${file}, ${Object.keys(names).length} names; Tencent's are not known of ${without.length}: ${without.join(", ")}`);
}
