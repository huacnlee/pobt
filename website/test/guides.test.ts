// The build guides' pages as built (dist/): run by `bun run test`, which builds first. Every guide of the app has its
// page in both languages; what search engines and a reader with no script need is in the HTML; every link in the site
// leads somewhere; every trade link is the site's of its realm.
import { describe, expect, test } from "bun:test";
import { existsSync, readdirSync, readFileSync } from "node:fs";
import { join } from "node:path";
import { inflateSync } from "node:zlib";
import type { Build, Refs } from "../../src/leveling/core/builds";
import { inTencent } from "../src/lib/trade";

const root = join(import.meta.dir, "..");
const dist = join(root, "dist");
const leveling = process.env.LEVELING_DIR ?? join(root, "../src/leveling");
const base = process.env.BASE_PATH ?? "/pobt";
const read = (path: string) => readFileSync(join(dist, path), "utf8");
const builds = readdirSync(join(leveling, "builds"))
  .filter((f) => f.endsWith(".json"))
  .map((f) => JSON.parse(readFileSync(join(leveling, "builds", f), "utf8")) as Build);
const refs = JSON.parse(readFileSync(join(leveling, "data/builds-ref.json"), "utf8")) as Refs;
const decode = (s: string) => s.replace(/&quot;|&#34;/g, '"').replace(/&#39;/g, "'").replace(/&lt;/g, "<").replace(/&gt;/g, ">").replace(/&#38;|&amp;/g, "&");
const all = (html: string, re: RegExp) => [...html.matchAll(re)].map((m) => decode(m[1]!));
const LANGS = [
  { lang: "en", dir: "guides", words: (w: { en: string; "zh-rCN": string }) => w.en },
  { lang: "zh-CN", dir: "zh-CN/guides", words: (w: { en: string; "zh-rCN": string }) => w["zh-rCN"] },
];
const pages = [
  { path: "index.html" },
  { path: "zh-CN/index.html" },
  ...LANGS.flatMap((l) => [{ path: `${l.dir}/index.html` }, ...builds.map((b) => ({ path: `${l.dir}/${b.id}/index.html` }))]),
];

describe("every page", () => {
  for (const { path } of pages)
    test(path, () => {
      const html = read(path);
      expect(html.match(/<h1[ >]/g)).toHaveLength(1);
      const [title] = all(html, /<title>([^<]+)<\/title>/g);
      const [description] = all(html, /<meta name="description" content="([^"]+)"/g);
      expect(title!.length).toBeGreaterThan(10);
      expect(description!.length).toBeGreaterThan(40);
      const [canonical] = all(html, /<link rel="canonical" href="([^"]+)"/g);
      expect(new URL(canonical!).pathname).toBe(`${base}/${path.replace(/index\.html$/, "")}`);
      expect(all(html, /<link rel="alternate" hreflang="([^"]+)"/g)).toEqual(["en", "zh-CN", "x-default"]);
      const ids = all(html, / id="([^"]+)"/g);
      expect(ids.filter((id, i) => ids.indexOf(id) !== i)).toEqual([]);
      for (const img of html.match(/<img [^>]+>/g) ?? []) expect(img).toMatch(/(?=.*width=)(?=.*height=)(?=.* alt)/);
      for (const svg of html.match(/<svg [^>]+>/g) ?? []) expect(svg).toMatch(/aria-label="[^"]+"|aria-hidden/);
      // every link of the site leads to a page, and to a place in it
      for (const href of all(html, /<a [^>]*?href="([^"]+)"/g)) {
        if (href.startsWith("#")) expect(ids, href).toContain(href.slice(1));
        else if (href.startsWith("/")) {
          const at = new URL(href, "http://x");
          const file = at.pathname.replace(`${base}/`, "");
          expect(existsSync(join(dist, file.endsWith("/") || !file ? `${file}index.html` : file)), href).toBe(true);
        }
      }
      const [og] = all(html, /<meta property="og:image" content="([^"]+)"/g);
      expect(existsSync(join(dist, new URL(og!).pathname.replace(`${base}/`, "")))).toBe(true);
      expect(html).not.toMatch(/国服|undefined|\[object Object\]|\{(gem|passive|unique|base|area|term):/);
    });

  test("titles and descriptions are each page's own", () => {
    for (const re of [/<title>([^<]+)/g, /<meta name="description" content="([^"]+)"/g]) {
      const list = pages.map((p) => all(read(p.path), re)[0]!);
      expect(new Set(list).size).toBe(list.length);
    }
  });
});

describe("a guide's page", () => {
  for (const b of builds)
    for (const { lang, dir, words } of LANGS)
      test(`${b.id} ${lang}`, () => {
        const html = read(`${dir}/${b.id}/index.html`);
        expect(html).toContain(words(b.name));
        // every stage and both variants are read with no script
        for (const s of b.stages) expect(html).toContain(`id="${s.id}"`);
        for (const v of ["start", "rich"]) expect(html).toContain(`data-only="${v}"`);
        const ld = all(html, /<script type="application\/ld\+json">([\s\S]+?)<\/script>/g).flatMap((x) => JSON.parse(x) as Record<string, unknown>[]);
        expect(ld.map((x) => x["@type"])).toEqual(["Article", "BreadcrumbList"]);
        // nothing said that nobody said
        for (const k of ["author", "aggregateRating", "review", "datePublished"]) expect(ld[0]).not.toHaveProperty(k);
        // whose guides it is made from: read on the page, and as what it is based on
        expect((ld[0]!.isBasedOn as { url: string; author: { name: string } }[]).map((x) => [x.url, x.author.name])).toEqual(b.credits.map((c) => [c.link, c.author]));
        for (const c of b.credits) {
          expect(html).toContain(`href="${c.link}"`);
          expect(decode(html)).toContain(c.author);
        }
        const host = lang === "en" ? "https://www.pathofexile.com" : "https://poe.game.qq.com";
        const trade = [...html.matchAll(/<a class="trade"[^>]*?href="([^"]+)"/g)].map((m) => new URL(decode(m[1]!)));
        expect(trade.length).toBeGreaterThan(20);
        for (const u of trade) {
          expect(u.origin).toBe(host);
          expect(u.pathname).toStartWith(b.game === "poe2" ? "/trade2/search/" : "/trade/search/");
          const { query } = JSON.parse(u.searchParams.get("q")!) as { query: { type?: string } };
          if (lang !== "en" && query.type) expect(query.type).toMatch(/[\u4e00-\u9fff]/);
        }
        const codes = all(html, /data-copy-text="(eNr[^"]+|eN[^"]+)"/g);
        expect(codes).toHaveLength(2);
        for (const code of codes) expect(inflateSync(Buffer.from(code, "base64url")).toString("utf8")).toContain(`treeVersion="${refs[b.game].tree}"`);
      });
});

test("the sitemap has every page of guides in both languages", () => {
  const map = read("sitemap.xml");
  for (const { dir } of LANGS) for (const b of builds) expect(map).toMatch(new RegExp(`<loc>https://[^<]+/${dir}/${b.id}/</loc>`));
});

test("a search in Tencent's words: its names, no stat it does not list, a group left empty gone", () => {
  const words = { types: { "Ice Shot": "冰霜射击" }, uniques: { Goldrim: "金缕帽" }, unlisted: ["a"], status: "securable" };
  const search = { query: { name: "Goldrim", type: "Ice Shot", status: { option: "online" }, stats: [{ type: "and", filters: [] }, { type: "count", filters: [{ id: "a" }] }, { type: "count", filters: [{ id: "a" }, { id: "b" }] }] } };
  expect(JSON.parse(inTencent(JSON.stringify(search), words))).toEqual({ query: { name: "金缕帽", type: "冰霜射击", status: { option: "securable" }, stats: [{ type: "and", filters: [] }, { type: "count", filters: [{ id: "b" }] }] } });
});
