// Writes assets/stash/ (the game's own pictures of its special stash tabs: each page's background, the frames of its
// slots, the tabs' and the pages' icons) and src/market/data/stash-art.ts, which imports them. They come from Grinding
// Gear Games' patch servers, as scripts/stash-layouts.mjs's tables do; the packages install on their own. Run again
// when a league redraws a tab:
//   bun scripts/stash-art.mjs
// The patch server's bundles are kept in the cache folder (the system's temp folder by default): --cache <dir>.
import { existsSync, mkdirSync, readFileSync, rmSync, writeFileSync } from "fs";
import { tmpdir } from "os";
import { dirname, join } from "path";
import { fileURLToPath } from "url";
import { decodeImage, findLayer, parseDDSHeader } from "dds-ktx-parser";
import { FileLoader } from "pathofexile-dat/bundles.js";
import sharp from "sharp";

const OUT = fileURLToPath(new URL("../assets/stash/", import.meta.url));
const MODULE = fileURLToPath(new URL("../src/market/data/stash-art.ts", import.meta.url));
const at = process.argv.indexOf("--cache");
const cacheRoot = at >= 0 ? process.argv[at + 1] : join(tmpdir(), "pobt-cdn");

const UI = "Art/2DArt/UIImages/InGame/";
const CLOTH = "MTX/FragmentTab/FragmentTabScarabsStacked";
// Each tab: its icon, a background for each of its pages (one alone: for all of them), and its pages' icons. The slots
// of some of Path of Exile's are drawn in its backgrounds; where those are not today's slots, the bare cloth is taken.
const ART = {
  poe1: {
    slots: ["MTX/CurrencyStash/Currency1x1Slot"],
    tall: "MTX/CurrencyStash/CurrencyCentreSlot",
    tabs: {
      currency: ["MTX/CurrencyTabIcon", ["MTX/CurrencyStash/CurrencyBackground"]],
      fragment: ["MTX/FragmentTabIcon", [CLOTH, "MTX/FragmentTab/FragmentTabBreach", CLOTH, "MTX/FragmentTab/FragmentTabEldritch", CLOTH, "MTX/FragmentTab/FragmentTabThreads"]],
      essence: ["MTX/EssenceTabIcon", ["MTX/EssenceStash/EssenceTabBackground"]],
      delirium: ["MTX/DeliriumTabIcon", ["MTX/DeliriumStash/DeliriumTabBackground"]],
      blight: ["MTX/BlightTabIcon", ["MTX/BlightStash/BlightTabBackground"]],
      delve: ["MTX/DelveTabIcon", ["MTX/DelveStash/DelveTabBackground"]],
      catalyst: ["MTX/MetamorphTabIcon", ["*/MetamorphTabBackground"]],
    },
  },
  poe2: {
    // plain, generic, fancy, epic: StashTabInventorySlotStyle's
    slots: ["MTX/StashItemBg", "MTX/StashItemGenericBg", "MTX/StashItemFancyBg", "MTX/StashItemEpicBg"],
    tall: "MTX/CurrencyStash/CurrencyStash2x3Slot",
    tabs: {
      currency: ["ConsoleNew/Stash/Icons/ConsoleCurrencyTabIcon", ["MTX/CurrencyStash/CurrencyStashBG"]],
      essence: ["ConsoleNew/Stash/Icons/ConsoleEssenceTabIcon", ["MTX/EssenceStash/EssenceTabBackground"]],
      socketable: [
        "ConsoleNew/Stash/Icons/ConsoleSocketableTabIcon",
        ["PageRunes", "PageKalguuranRunes", "PageSoulcores", "PageIdols", "PageAncient"].map((p) => `MTX/SocketableStash/${p}`),
        ["Rune", "KalguuranRune", "Soulcore", "Talisman", "AncientAugment"].map((p) => `MTX/SocketableStash/SocketableStashIcon${p}`),
      ],
      ritual: ["ConsoleNew/Stash/Icons/ConsoleRitualTabIcon", ["MTX/RitualStash/RitualStashBG"]],
      breach: ["ConsoleNew/Stash/Icons/ConsoleBreachTabIcon", ["MTX/BreachStash/BreachStashBG"]],
      delirium: ["ConsoleNew/Stash/Icons/ConsoleDeliriumTabIcon", ["MTX/DeliriumStash/DeliriumStashBG"]],
      abyss: ["ConsoleNew/Stash/Icons/ConsoleAbyssTabIcon", ["MTX/AbyssStash/AbyssStashBG"]],
      expedition: ["ConsoleNew/Stash/Icons/ConsoleExpeditionTabIcon", ["MTX/ExpeditionStash/ExpeditionStashBG"]],
      fragment: ["ConsoleNew/Stash/Icons/ConsoleFragmentTabIcon", ["MTX/FragmentTab/FragmentStashBG"]],
    },
  },
};

async function get(url) {
  const res = await fetch(url);
  if (!res.ok) throw new Error(`${url}: HTTP ${res.status}`);
  return res;
}
const versions = await (await get("https://poe-versions.obsoleet.org")).json();

/** What gives a UI picture of a game by its name, as raw RGBA. */
async function pictures(game) {
  const version = game === "poe1" ? versions.poe : versions.poe2;
  const cache = join(cacheRoot, version);
  mkdirSync(cache, { recursive: true });
  const loader = await FileLoader.create({
    fetchFile: async (name) => {
      const file = join(cache, name.replaceAll("/", "_"));
      if (existsSync(file)) return readFileSync(file);
      const data = Buffer.from(await (await get(`https://${game === "poe1" ? "patch" : "patch-poe2"}.poecdn.com/${version}/Bundles2/${name}`)).arrayBuffer());
      writeFileSync(file, data);
      return data;
    },
  });
  // "<name>" "<texture>" x1 y1 x2 y2, a line each
  const list = new Map();
  for (const line of Buffer.from(await loader.getFileContents("Art/UIImages1.txt")).toString("utf16le").split(/\r?\n/)) {
    const m = line.match(/"([^"]+)" "([^"]+)" (\d+) (\d+) (\d+) (\d+)/);
    if (m) list.set(m[1], { file: m[2], left: +m[3], top: +m[4], width: m[5] - m[3] + 1, height: m[6] - m[4] + 1 });
  }
  return async (name) => {
    const key = name.startsWith("*/") ? [...list.keys()].find((k) => k.startsWith(UI) && !/4k/i.test(k) && k.endsWith(name.slice(1))) : UI + name;
    const image = list.get(key);
    if (!image) throw new Error(`${game} has no ${name}`);
    const dds = new Uint8Array(await loader.getFileContents(image.file));
    const info = parseDDSHeader(dds);
    const layer = findLayer(info, 0);
    const rgba = decodeImage(dds, info.format, layer);
    const { left, top, width, height } = image;
    return sharp(Buffer.from(rgba.buffer, rgba.byteOffset, rgba.byteLength), { raw: { width: info.shape.width, height: info.shape.height, channels: 4 } }).extract({ left, top, width, height });
  };
}

/** A slot's frame without the shadow around it, so that it fills its slot: the box of its opaque pixels. */
async function framed(image) {
  const { data, info } = await image.raw().toBuffer({ resolveWithObject: true });
  const { width, height } = info;
  let [left, top, right, bottom] = [width, height, 0, 0];
  for (let y = 0; y < height; y++)
    for (let x = 0; x < width; x++)
      if (data[(y * width + x) * 4 + 3] > 240) [left, top, right, bottom] = [Math.min(left, x), Math.min(top, y), Math.max(right, x), Math.max(bottom, y)];
  return sharp(data, { raw: { width, height, channels: 4 } }).extract({ left, top, width: right - left + 1, height: bottom - top + 1 });
}

rmSync(OUT, { recursive: true, force: true });
const imports = [];
const wrote = new Map();
let bytes = 0;
for (const game of Object.keys(ART)) {
  const picture = await pictures(game);
  /** Writes a picture once, and answers the name its module is imported by. */
  const write = async (name, as, make = (p) => p, quality = 80) => {
    const key = `${game} ${name}`;
    if (wrote.has(key)) return wrote.get(key);
    const file = join(OUT, game, `${as}.webp`);
    mkdirSync(dirname(file), { recursive: true });
    const image = await make(await picture(name));
    bytes += (await image.webp({ quality, effort: 6 }).toFile(file)).size;
    const id = `${game}_${as.replaceAll("-", "_")}`;
    imports.push(`import ${id} from "../../../assets/stash/${game}/${as}.webp";`);
    wrote.set(key, id);
    return id;
  };
  const art = ART[game];
  const small = (p) => p.resize(64, 64, { fit: "inside", withoutEnlargement: true });
  const slots = [];
  for (const [i, name] of art.slots.entries()) slots.push(await write(name, `slot-${i}`, framed, 92));
  const tall = await write(art.tall, "slot-tall", framed, 92);
  const tabs = [];
  for (const [id, [icon, pages, pageIcons]] of Object.entries(art.tabs)) {
    const i = await write(icon, `icon-${id}`, small, 90);
    const back = [];
    for (const [n, name] of pages.entries()) back.push(await write(name, name === CLOTH ? "cloth" : `${id}${pages.length > 1 ? `-${n}` : ""}`, (p) => p.removeAlpha()));
    const icons = [];
    for (const [n, name] of (pageIcons ?? []).entries()) icons.push(await write(name, `icon-${id}-${n}`, small, 90));
    tabs.push(`      ${id}: { icon: ${i}, pages: [${back.join(", ")}]${icons.length ? `, icons: [${icons.join(", ")}]` : ""} },`);
  }
  art.module = `  ${game}: {\n    slots: [${slots.join(", ")}],\n    tall: ${tall},\n    tabs: {\n${tabs.join("\n")}\n    },\n  },`;
}
writeFileSync(
  MODULE,
  `// Written by scripts/stash-art.mjs: the game's own pictures of its special stash tabs.
import type { ImageAsset } from "nsh";
${imports.join("\n")}

export interface StashTabArt {
  icon: ImageAsset;
  /** The background of each page; one alone is every page's. */
  pages: ImageAsset[];
  /** The pages' icons, where the game has them. */
  icons?: ImageAsset[];
}

/** The side of a tab's background, in the units its slots stand in (core/stash.ts). */
export const STASH_SIDE = 936;

/** Of each game: a slot's frame by its style (StashSlot.f; one alone is every style's), that of a slot taller than
 * wide, and each tab's. */
export const STASH_ART: Record<"poe1" | "poe2", { slots: ImageAsset[]; tall: ImageAsset; tabs: Record<string, StashTabArt> }> = {
${Object.values(ART).map((a) => a.module).join("\n")}
};
`,
);
console.log(`wrote ${wrote.size} pictures, ${(bytes / 1024).toFixed(0)} KB`);
