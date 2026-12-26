// The passive tree's artwork as Path of Building draws it (service/tree.lua `art`, after PassiveTreeView:Draw and
// DrawAsset): POB's own image files from its TreeData folder, the sprites in them, and which sprite each node shows in
// each state. Kept once per tree (and cluster jewel layout); the canvas loads each image file once. How it is drawn: paint.ts.
import { Pob } from "pobt/native";
import { pob } from "../../session";
import { type Art, type ArtData, HALF_GRAY, makeArt, source, type Tinted, tintKey } from "./paint";
export * from "./paint";

const arts = new Map<string, Promise<Art>>();

/** The art of the active tree with cluster jewel layout `key`, read from POB once. */
export function loadArt(key: string): Promise<Art> {
  let a = arts.get(key);
  if (!a) {
    a = pob<ArtData>("tree.art").then(async (data) => {
      const art = makeArt(data);
      const dim: [number, string][] = [];
      data.sprites.forEach((sp, i) => sp[7] === 1 && dim.push([i + 1, HALF_GRAY]));
      if (dim.length) art.dim = await loadTinted(art, dim).catch(() => undefined);
      return art;
    });
    a.catch(() => arts.delete(key));
    arts.set(key, a);
  }
  return a;
}

const tintings = new Map<string, Promise<Tinted>>();

/** The sprites of `wants` (`[sprite, "#rrggbb"]`) multiplied by their colours, made by the host off the UI thread once
 * for each set asked. */
export function loadTinted(art: Art, wants: [number, string][]): Promise<Tinted> {
  const cells: [string, number, number, number, number, number][] = [];
  const keys: string[] = [];
  for (const [s, colour] of wants) {
    const src = source(art, s);
    if (!src) continue;
    cells.push([src.url, Math.round(src.sx), Math.round(src.sy), Math.round(src.sw), Math.round(src.sh), parseInt(colour.slice(1), 16)]);
    keys.push(tintKey(s, colour));
  }
  const request = JSON.stringify(cells);
  let t = tintings.get(request);
  if (!t) {
    // the heat maps of a few stats and depths, and the trees compared
    if (tintings.size >= 16) tintings.clear();
    t = Pob.treeTint(request).then((json) => {
      if (!json) throw new Error("the tinted tree art could not be made");
      const made = JSON.parse(json) as { pages: { uri: string }[]; cells: ([number, number, number, number, number] | null)[] };
      const out: Tinted = new Map();
      made.cells.forEach((c, i) => {
        const page = c && made.pages[c[0] - 1];
        if (c && page) out.set(keys[i]!, { url: page.uri, sx: c[1], sy: c[2], sw: c[3], sh: c[4] });
      });
      return out;
    });
    t.catch(() => tintings.delete(request));
    tintings.set(request, t);
  }
  return t;
}

