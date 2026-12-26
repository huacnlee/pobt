// The game's passive tree on the guides' pages, as built (dist/): the packed tree of each game holds together, and has
// every passive the pages light and name.
import { describe, expect, test } from "bun:test";
import { existsSync, readdirSync, readFileSync, statSync } from "node:fs";
import { join } from "node:path";
import { gzipSync } from "node:zlib";
import sharp from "sharp";
import { pagesOf } from "../../scripts/guide-tree.mjs";
import { SET_COLOURS, type TreeOfGuide } from "../src/lib/guide-tree";
import { readTree, type TreeFile, type WordsFile, wordsOf } from "../src/lib/tree-data";

const dist = join(import.meta.dir, "../dist");
const game = join(dist, "game");
const json = <T>(path: string) => JSON.parse(readFileSync(path, "utf8")) as T;

test("the page's words have the weapon sets' colours the tree has", () => {
  const css = readFileSync(join(import.meta.dir, "../src/styles/guide.css"), "utf8");
  SET_COLOURS.forEach((colour, i) => expect(css).toContain(`.s${i + 1} { --set: ${colour}; }`));
});

test.if(existsSync(join(game, "poe2/tree")))("a passive that is another for a class is that class's", () => {
  const root = join(game, "poe2/tree");
  const file = json<TreeFile>(join(root, "tree.json"));
  const words = json<WordsFile>(join(root, "words.en.json"));
  const of = (ascendancy: string) => {
    const tree = readTree(file, "", ascendancy);
    return [wordsOf(words, file, tree.ascendancy)(11037)?.[0], tree.art.byNode.get(11037)!.baseOn] as const;
  };
  const [ranger, duelist] = [of("Deadeye"), of("Master at Arms")];
  expect([ranger[0], duelist[0]]).toEqual(["Volatile Catalyst", "Combatant"]);
  expect(duelist[1]).not.toBe(ranger[1]);
});

test("images laid out on a page keep clear of each other and of its edge", () => {
  const items = Array.from({ length: 900 }, (_, i) => ({ w: 20 + ((i * 37) % 90), h: 15 + ((i * 53) % 70), x: (i % 30) * 100, y: Math.floor(i / 30) * 100 }));
  const pages = pagesOf(items);
  expect(pages.length).toBeGreaterThan(1);
  let count = 0;
  for (const page of pages) {
    const placed = [...(page.at as Map<(typeof items)[number], [number, number]>)].map(([{ w, h }, [x, y]]) => ({ x, y, w, h }));
    count += placed.length;
    for (const [i, a] of placed.entries()) {
      expect(a.x + a.w).toBeLessThanOrEqual(page.w);
      expect(a.y + a.h).toBeLessThanOrEqual(page.h);
      expect(placed.slice(i + 1).some((b) => a.x < b.x + b.w && b.x < a.x + a.w && a.y < b.y + b.h && b.y < a.y + a.h)).toBe(false);
    }
  }
  expect(count).toBe(items.length);
});

// a site built without the game's art has none of it
for (const g of existsSync(game) ? ["poe1", "poe2"] : []) {
  const root = join(game, g, "tree");
  const file = json<TreeFile>(join(root, "tree.json"));

  describe(g, () => {
    test("every image and its smaller copies are there, at their sizes", async () => {
      // what a page loads before the tree shows (its data travels compressed), and the most one image of it takes
      for (const f of readdirSync(root)) expect(f.endsWith(".json") ? gzipSync(readFileSync(join(root, f))).length : statSync(join(root, f)).size, f).toBeLessThan(720 * 1024);
      const sizes = new Map<string, { width: number; height: number }>();
      for (const name of readdirSync(root).filter((f) => f.endsWith(".webp"))) {
        const { width, height } = await sharp(join(root, name)).metadata();
        sizes.set(name, { width: width!, height: height! });
      }
      for (const [w, h, full, ...smaller] of file.images) {
        expect(sizes.get(full)).toEqual({ width: w, height: h });
        for (const copy of smaller) {
          const [name, part] = copy.split("#");
          expect(sizes.has(name!), copy).toBe(true);
          if (!part) continue;
          const [x, y, pw, ph] = part.split(",").map(Number);
          expect(x! + pw!).toBeLessThanOrEqual(sizes.get(name!)!.width);
          expect(y! + ph!).toBeLessThanOrEqual(sizes.get(name!)!.height);
        }
      }
      for (const [image, x, y, w, h] of file.sprites) {
        const [iw, ih] = file.images[image! - 1]!;
        expect(x! + w!).toBeLessThanOrEqual(iw);
        expect(y! + h!).toBeLessThanOrEqual(ih);
      }
    });

    test("each passive has its name in every language, and its stats", () => {
      for (const language of ["en", "zh-CN"]) {
        const words = json<WordsFile>(join(root, `words.${language}.json`));
        expect(words.of).toHaveLength(file.nodes.id.length);
        for (const i of words.of) expect(words.texts[i]).toBeDefined();
        expect(JSON.stringify(words)).not.toMatch(/国服|國服|\^x?[0-9A-F]{6}/);
      }
    });

    for (const dir of ["guides", "zh-CN/guides"])
      for (const id of readdirSync(join(dist, dir)).filter((d) => d.startsWith(g) && !d.includes(".")))
        test(`${dir}/${id}`, () => {
          const html = readFileSync(join(dist, dir, id, "index.html"), "utf8");
          const data = /id="tree-data">(.*?)<\/script>/s.exec(html);
          // a guide whose author does not say which passives to take says so in place of the tree
          if (!data) return void expect(html).toMatch(/does not say which passives|没写点哪些天赋/);
          const guide = JSON.parse(data[1]!) as TreeOfGuide;
          const tree = readTree(file, "", guide.ascendancy);
          const has = (ids: number[]) => expect(ids.filter((n) => !tree.art.byNode.has(n))).toEqual([]);
          // the other ascendancies are not on the page
          expect(new Set(tree.model.nodes.flatMap((n) => (n.ascendancy ? [n.ascendancy] : [])))).toEqual(new Set([tree.ascendancy]));
          has([guide.start, ...guide.named.map(([, n]) => n)]);
          for (const [stage, of] of Object.entries(guide.chapters))
            for (const [variant, c] of Object.entries(of)) {
              has([...c.had, ...c.now, ...c.ascHad, ...c.ascNow, ...c.joints, ...c.named.map((n) => n.id)]);
              expect(c.now.filter((n) => c.had.includes(n))).toEqual([]);
              for (const n of [...c.ascHad, ...c.ascNow]) expect(tree.model.byId.get(n)!.ascendancy).toBe(tree.ascendancy);
              // the weapon sets' passives are among the chapter's
              for (const n of c.sets?.flat() ?? []) expect([...c.had, ...c.now]).toContain(n);
              expect(html).toContain(`data-stage="${stage}"`);
              expect(["start", "rich"]).toContain(variant);
            }
          // the art told as the ascendancy's own, drawn in full, is where its passives are
          const own = tree.art.data.groups.filter((x) => tree.art.groupAsc(x) === tree.ascendancy);
          expect(own.length).toBeGreaterThan(0);
          const at = tree.model.nodes.filter((n) => n.ascendancy === tree.ascendancy);
          const shift = tree.shift ?? { dx: 0, dy: 0 };
          for (const [x, y] of own) expect(Math.min(...at.map((n) => Math.hypot(n.x - x - shift.dx, n.y - y - shift.dy)))).toBeLessThan(1500);
        });
  });
}
