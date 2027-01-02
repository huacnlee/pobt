// The build guides' pages as built (dist/): run by `bun run test`, which builds first. Every guide of the app has its
// page in both languages; what search engines and a reader with no script need is in the HTML; every link in the site
// leads somewhere; every trade link is the site's of its realm.
import { describe, expect, test } from "bun:test";
import { existsSync, readdirSync, readFileSync, statSync } from "node:fs";
import { join } from "node:path";
import { inflateSync } from "node:zlib";
import { type Build, type Refs, saysPassives, variantsOf } from "../../src/leveling/core/builds";
import type { Card } from "../src/lib/guides";
import type { Guide } from "../src/lib/guides";
import { keysOf, playOf } from "../src/lib/keys";
import { LEAGUE_DAYS, LEAGUES, LEAGUES_CHECKED } from "../src/lib/leagues";
import { inTencent, type TencentWords, tradeHref } from "../src/lib/trade";

const root = join(import.meta.dir, "..");
const dist = join(root, "dist");
const leveling = process.env.LEVELING_DIR ?? join(root, "../src/leveling");
const base = process.env.BASE_PATH ?? "/pobt";
const read = (path: string) => readFileSync(join(dist, path), "utf8");
const guides = process.env.GUIDES_DIR ?? join(root, "../guides");
const builds = ["poe1", "poe2"].flatMap((game) => readdirSync(join(guides, game)).map((f) => JSON.parse(readFileSync(join(guides, game, f), "utf8")) as Build));
const refs = JSON.parse(readFileSync(join(leveling, "data/builds-ref.json"), "utf8")) as Refs;
const decode = (s: string) => s.replace(/&quot;|&#34;/g, '"').replace(/&#39;/g, "'").replace(/&lt;/g, "<").replace(/&gt;/g, ">").replace(/&#38;|&amp;/g, "&");
const all = (html: string, re: RegExp) => [...html.matchAll(re)].map((m) => decode(m[1]!));
const pictures = existsSync(join(dist, "game/manifest.json"));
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

describe("the way through the site", () => {
  for (const { path } of [...pages, { path: "privacy.html" }])
    test(path, () => {
      const html = read(path);
      const [head, foot] = [html.slice(html.indexOf("<header"), html.indexOf("</header>")), html.slice(html.indexOf("<footer"))];
      const zh = path.startsWith("zh-CN");
      expect(head).toContain(`class="to-guides" href="${base}/${zh ? "zh-CN/" : ""}guides/"`);
      expect(/class="to-guides"[^>]*aria-current/.test(head)).toBe(path.includes("guides/"));
      // the source is linked at the foot alone, and once
      expect(head).not.toMatch(/github\.com\/(?!sponsors)/);
      expect(foot.match(/>GitHub</g)).toHaveLength(1);
      // the page in each language, this one's marked
      const languages = [...head.matchAll(/<a href="([^"]+)" hreflang="([^"]+)"([^>]*)>/g)].map((m) => [m[2], m[1], m[3]!.includes("aria-current")]);
      const own = path.replace(/^zh-CN\//, "").replace(/index\.html$/, "");
      expect(languages).toEqual(path.startsWith("privacy") ? [] : [["en", `${base}/${own}`, !zh], ["zh-CN", `${base}/zh-CN/${own}`, zh]]);
    });
  for (const { dir } of LANGS)
    test(`every guide leads to every other, at the same chapter: ${dir}`, () => {
      for (const b of builds) {
        const html = read(`${dir}/${b.id}/index.html`);
        const list = [...html.matchAll(/<a href="([^"]+)" data-chapters="([^"]+)"( aria-current="page")?>/g)].map((m) => [m[1], m[2], !!m[3]]);
        expect(list.sort()).toEqual(builds.map((x) => [`${base}/${dir}/${x.id}/`, x.stages.map((s) => s.id).join(" "), x.id === b.id]).sort());
        // the trade links are the league's now, with none to choose
        expect(html).not.toContain('id="league"');
        expect(JSON.parse(/id="leagues">([^<]+)/.exec(html)![1]!)).toEqual({ official: LEAGUES.official[b.game][0], tencent: LEAGUES.tencent[b.game][0] });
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
        for (const v of variantsOf(b)) expect(html).toContain(`data-only="${v}"`);
        // the choice of them, only where there is one
        expect(html.includes('id="v-rich"')).toBe(!!b.variants.rich);
        const ld = all(html, /<script type="application\/ld\+json">([\s\S]+?)<\/script>/g).flatMap((x) => JSON.parse(x) as Record<string, unknown>[]);
        expect(ld.map((x) => x["@type"])).toEqual(["Article", "BreadcrumbList"]);
        // nothing said that nobody said
        for (const k of ["author", "aggregateRating", "review", "datePublished"]) expect(ld[0]).not.toHaveProperty(k);
        // whose guides it is made from: read on the page, and as what it is based on
        expect((ld[0]!.isBasedOn as { url: string; author: { name: string } }[]).map((x) => [x.url, x.author.name])).toEqual(b.credits.map((c) => [c.link, c.author]));
        for (const c of b.credits) {
          expect(html).toContain(`href="${b.credits.find((x) => x.author === c.author)!.link}"`);
          expect(decode(html)).toContain(c.author);
        }
        // nothing of the site's or the game's data as it is stored
        // (a guide's own title may be "[1.0] …")
        const text = b.credits.reduce((s, c) => s.replaceAll(c.title, ""), decode(html.replace(/<(script|style)[\s\S]*?<\/\1>/g, "").replace(/<[^>]+>/g, " ")));
        expect(text).not.toMatch(/[{}[\]]|(?<!尚未按 [\d.]+ )核对|未核实/);
        // every name has its card, and its picture where the site has the game's
        const { cards, tencent } = JSON.parse(/id="cards">([\s\S]+?)<\/script>/.exec(html)![1]!) as { cards: Record<string, Card>; tencent: TencentWords };
        const shown = [...html.matchAll(/<span class="n ([^"]+)" data-ref="([^"]+)">(<img [^>]+>)?/g)];
        expect(shown.length).toBeGreaterThan(100);
        for (const [, kind, ref, img] of shown) {
          expect(cards, ref).toHaveProperty([decode(ref!)]);
          if (pictures && !/^(term|gear)/.test(kind!)) expect(img, ref).toBeDefined();
        }
        for (const ref of all(html, /data-ref="([^"]+)"/g)) expect(cards, ref).toHaveProperty([ref]);
        const own = refs[b.game];
        for (const [ref, c] of Object.entries(cards)) {
          const [kind, name] = [ref.slice(0, ref.indexOf(":")), ref.slice(ref.indexOf(":") + 1)];
          for (const t of [c.title, c.what, ...c.text, ...c.how]) expect(t, ref).not.toMatch(/[{}[\]]|undefined/);
          // a gem says first what to have for it
          if (kind === "gem") expect(c.need?.text, ref).toBeTruthy();
          if (c.names) {
            // what is copied is the name alone, as each realm's game has it
            // (a place of the equipment board has the stage and the place before it)
            expect(c.names.en).toBe(kind === "gear" ? name!.split("/").slice(3).join("/") : name!);
            expect(c.names.cn).toMatch(/[\u4e00-\u9fff]/);
            for (const n of Object.values(c.names)) expect(n).not.toMatch(/[\n↗]|https?:/);
          }
          const traded = kind === "unique" || kind === "base" || (kind === "gem" && own.gems[name]!.tier !== 0);
          if (kind !== "gear") expect(!!c.search, ref).toBe(traded);
          if (!c.search) continue;
          for (const realm of ["official", "tencent"] as const) {
            const u = new URL(tradeHref(b.game, realm, LEAGUES[realm][b.game][0], c.search, tencent));
            expect(u.origin).toBe(realm === "official" ? "https://www.pathofexile.com" : "https://poe.game.qq.com");
            expect(u.pathname).toStartWith(b.game === "poe2" ? "/trade2/search/" : "/trade/search/");
            const { query } = JSON.parse(u.searchParams.get("q")!) as { query: { type?: string } };
            if (realm === "tencent" && query.type) expect(query.type).toMatch(/[\u4e00-\u9fff]/);
          }
        }
        // the page sends its reader nowhere but to a chapter, and has no shop at its end
        const chapters = b.stages.map((s) => `#${s.id}`);
        for (const href of all(html, /<a [^>]*?href="(#[^"]+)"/g)) expect([...chapters, "#main"]).toContain(href);
        expect(html).not.toMatch(/<a [^>]*href="[^"]*\/trade2?\//);
        expect(html).not.toContain('type="checkbox"');
        // the first chapter is all new, so nothing in it is marked as it
        expect(html.slice(html.indexOf(`id="${b.stages[0]!.id}"`), html.indexOf(`id="${b.stages[1]!.id}"`))).not.toContain('class="fresh"');
        const codes = all(html, /data-copy-text="(eNr[^"]+|eN[^"]+)"/g);
        expect(codes).toHaveLength(variantsOf(b).length);
        for (const code of codes) expect(inflateSync(Buffer.from(code, "base64url")).toString("utf8")).toContain(`treeVersion="${refs[b.game].tree}"`);
      });
});

test("what to get right: a title and the rest, a drawing where there is one, in the chapters it is about", () => {
  const mechanics = [
    "{gem:Snipe}, the timing: hold it, wait. {gem:Window of Opportunity I} does 35% more.",
    "{gem:Tornado Shot}, the copies: shoot into it.",
    "Optional (added by POBT): fire both without swapping. {gem:Permafrost Bolts} on set 1, {gem:Fragmentation Rounds} on set 2, both by {gem:Crossbow Shot}.",
    "Resistance of 7.5 is enough.",
  ].map((en) => ({ en, "zh-rCN": en }));
  const stage = (...gems: string[]) => ({ links: [{ gems }] });
  const stages = [stage("Snipe"), stage("Tornado Shot", "Permafrost Bolts")];
  const g = { b: { mechanics, stages }, words: (w: { en: string }) => w.en, plainText: (x: string) => x.replace(/\{\w+:|\}/g, "") } as unknown as Guide;
  const plain = { title: "", text: "Resistance of 7.5 is enough.", ours: false };
  expect(keysOf(g, stages[0] as never)).toEqual([{ title: "{gem:Snipe}, the timing", text: "Hold it, wait. {gem:Window of Opportunity I} does 35% more.", ours: false, drawing: "timing" }, plain]);
  expect(keysOf(g, stages[1] as never)).toEqual([
    { title: "{gem:Tornado Shot}, the copies", text: "Shoot into it.", ours: false, drawing: "tornado" },
    { title: "Fire both without swapping", text: "{gem:Permafrost Bolts} on set 1, {gem:Fragmentation Rounds} on set 2, both by {gem:Crossbow Shot}.", ours: true, drawing: "sets" },
    plain,
  ]);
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

describe("the choice of a guide", () => {
  for (const { lang, dir } of LANGS)
    test(lang, () => {
      const html = read(`${dir}/index.html`);
      const cards = [...html.matchAll(/<li data-class="[^"]+">([\s\S]*?)<\/li>/g)].map((m) => m[1]!);
      expect(cards).toHaveLength(builds.length);
      // the card is the one link, with nothing to press in it and three tags at most
      for (const c of cards) {
        expect(c.match(/<a /g)).toHaveLength(1);
        expect(c).not.toMatch(/<button|<select/);
        expect(/class="tags">([\s\S]*?)<\/span><\/span>/.exec(c)![1]!.match(/<span/g)!.length).toBeLessThanOrEqual(3);
      }
    });
});

test("no picture for a phone or a page is heavy", () => {
  if (!pictures) return;
  // the tree's sheets of images are loaded as they are drawn: tree.spec.ts
  for (const f of readdirSync(join(dist, "game"), { recursive: true, withFileTypes: true })) if (f.name.endsWith(".webp") && !/^(\d+(-\d)?|mini)\.webp$/.test(f.name)) expect(statSync(join(f.parentPath, f.name)).size, f.name).toBeLessThan(200 * 1024);
});

test("the leagues of the trade links are not old", () => {
  const days = (Date.now() - Date.parse(LEAGUES_CHECKED)) / 86_400_000;
  expect(days, `read on ${LEAGUES_CHECKED}: run bun scripts/guide-leagues.mjs`).toBeLessThan(LEAGUE_DAYS);
});

describe("the vendor's search", () => {
  type Search = { en: string; cn: string };
  const words = JSON.parse(readFileSync(join(leveling, "data/builds-words.json"), "utf8")) as Record<string, { merchant: Record<string, Search> }>;
  const finds = (search: string, line: string) => new RegExp(search.slice(1, -1), "i").test(line);
  test("finds the lines it is for, at any roll, and no other", () => {
    const { merchant } = words.poe2!;
    const q = (k: string, l: keyof Search) => `"${merchant[k]![l]}"`;
    expect(finds(q("explicit|#% increased Movement Speed", "en"), "15% increased Movement Speed")).toBe(true);
    expect(finds(q("explicit|#% increased Movement Speed", "cn"), "移动速度提高 15%")).toBe(true);
    expect(finds(q("explicit|Adds # to # Physical Damage to Attacks", "en"), "Adds 2 to 5 Physical Damage to Attacks")).toBe(true);
    expect(finds(q("explicit|Adds # to # Physical Damage to Attacks", "en"), "12% increased Physical Damage")).toBe(false);
    for (const [l, line] of [["en", "+12% to Cold Resistance"], ["cn", "+12% 冰霜抗性"]] as const) expect(finds(q("pseudo|+#% total Elemental Resistance", l), line)).toBe(true);
    expect(finds(q("pseudo|+# total maximum Life", "en"), "+30 to maximum Mana")).toBe(false);
  });
  test("is on every guide, and fits the game's box", () => {
    for (const b of builds) {
      const list = all(read(`guides/${b.id}/index.html`), /data-merchant="(\{[^"]+\})"/g).map((x) => JSON.parse(x) as Search);
      expect(list.length).toBeGreaterThan(0);
      for (const s of list) for (const text of Object.values(s)) {
        expect(text).toMatch(/^"[^"]+"$/);
        expect(text.length).toBeLessThanOrEqual(250);
      }
    }
  });
});

describe("the game's build planner", () => {
  const files = readdirSync(join(dist, "guides/planner")).sort();
  test("a file for each chapter of a Path of Exile 2 guide and its variants, in both languages; none of Path of Exile's", () => {
    const want = builds.filter((b) => b.game === "poe2").flatMap((b) => variantsOf(b).flatMap((v) => b.stages.flatMap((s) => ["en", "zh-CN"].map((l) => `${[b.id, v, s.id, l].join(".")}.build`))));
    expect(files).toEqual(want.sort());
    for (const f of files) {
      const p = JSON.parse(read(`guides/planner/${f}`)) as { name: string; passives: unknown[]; skills: unknown[] };
      expect(p.name).toStartWith("POBT ");
      expect(/[\u4e00-\u9fff]/.test(p.name), f).toBe(f.includes(".zh-CN."));
      expect(p.skills.length).toBeGreaterThan(0);
      if (saysPassives(builds.find((b) => f.startsWith(`${b.id}.`))!)) expect(p.passives.length).toBeGreaterThan(0);
    }
  });
});

test("a chapter has only the ways to play that are its own", () => {
  const stage = (from: number, to: number, acts: number[], ...gems: string[]) => ({ from, to, acts, links: [{ gems }] });
  const stages = [stage(1, 15, [1], "Contagion", "Dash"), stage(15, 31, [2], "Ice Nova", "Dash"), stage(31, 65, [3, 4], "Ice Nova", "Frost Wall"), stage(65, 80, [], "Frost Wall", "Dash")];
  const shown = (when: string, ...gems: string[]) => {
    const g = { b: { stages, rotation: [{ when: { en: when }, gems, how: { en: "" } }] } } as unknown as Guide;
    return stages.map((s) => playOf(g, s as never).length).join("");
  };
  expect(shown("Packs, act 1")).toBe("1000");
  expect(shown("Packs, from act 2")).toBe("0111");
  expect(shown("Bosses, level 14 to 30")).toBe("1100");
  expect(shown("Bosses, levels 15 to 30")).toBe("0100");
  expect(shown("Bosses, up to level 21")).toBe("1100");
  expect(shown("Bosses, to level 14")).toBe("1000");
  expect(shown("Before a boss appears, from level 42")).toBe("0011");
  expect(shown("Packs, from maps on")).toBe("0001");
  expect(shown("Bosses in the campaign", "Dash")).toBe("1100");
  // by the skills: not before all are had, nor once none is
  expect(shown("Packs", "Ice Nova")).toBe("0110");
  expect(shown("Bosses", "Dash", "Frost Wall")).toBe("0011");
  expect(shown("Leveling: everything", "Dash")).toBe("1100");
  expect(shown("Before Frost Wall, harder hits", "Dash")).toBe("1100");
  expect(shown("Before Ice Nova", "Dash")).toBe("1100");
  // one given up later leaves the rest
  expect(shown("Rares", "Ice Nova", "Dash")).toBe("0111");
  // nothing to tell by: everywhere
  expect(shown("Bosses", "Some Item's Skill")).toBe("1111");
  expect(shown("Packs")).toBe("1111");
});

// the site has POBT in the browser when web/build.mjs's folder is there (web-app.mjs)
describe("POBT in the browser", () => {
  const online = existsSync(join(dist, "app/index.html"));
  const samples = JSON.parse(readFileSync(join(root, "../web/samples.json"), "utf8")) as Record<string, { id: string }[]>;
  for (const path of ["index.html", "zh-CN/index.html"])
    test(`${path}: ${online ? "leads to it and to its samples" : "says nothing of it"}`, () => {
      const html = read(path);
      const links = all(html, /href="([^"]*\/app\/[^"]*)"/g);
      const opens = Object.entries(samples).flatMap(([game, list]) => list.map((s) => `${base}/app/#${game}/sample:${s.id}`));
      expect(links.filter((l) => l.includes("#")).sort()).toEqual(online ? opens.sort() : []);
      expect(links.filter((l) => l === `${base}/app/`)).toHaveLength(online ? 2 : 0);
      for (const id of ["download", "script"]) expect(html).toContain(` id="${id}"`);
      expect(html).toContain("pobt-windows-x86_64-setup.exe");
    });
  test("every page's bar has it", () => {
    for (const { path } of pages) expect(read(path).includes(`class="to-guides to-online" href="${base}/app/"`), path).toBe(online);
  });
});
