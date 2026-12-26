// The text of a page saved from a browser ("Web page, complete" or "HTML only"), to be read as a guide's source. A name of
// a gem or an item is an element inside its sentence: the sentence stays whole, with the name in it.
//
//   bun .claude/skills/build-guide/page-text.mjs <page.html>... > page.txt
//
// Headings start with #, list items with -, a picture outside a sentence is [its words or its file's name].
import { readFileSync } from "node:fs";
import { basename } from "node:path";

const BLOCK = new Set("address article aside blockquote body button caption dd details dialog div dl dt fieldset figcaption figure footer form h1 h2 h3 h4 h5 h6 header hr html label legend li main nav ol option p pre section select summary table tbody td tfoot th thead tr ul".split(" "));
const SILENT = "script|style|noscript|svg|template|head|iframe";
const NAMED = { amp: "&", lt: "<", gt: ">", quot: '"', apos: "'", nbsp: " ", ndash: "–", mdash: "—", hellip: "…", rsquo: "’", lsquo: "‘", rdquo: "”", ldquo: "“", times: "×", rarr: "→", bull: "•" };
const decode = (s) => s.replace(/&(?:#x([0-9a-f]+)|#(\d+)|(\w+));/gi, (all, hex, dec, name) => (hex || dec ? String.fromCodePoint(hex ? Number.parseInt(hex, 16) : Number(dec)) : (NAMED[name] ?? all)));

const attr = (tag, name) => decode(new RegExp(`\\s${name}\\s*=\\s*(?:"([^"]*)"|'([^']*)'|([^\\s>]+))`, "i").exec(tag)?.slice(1).find((x) => x !== undefined) ?? "");

export function textOf(html) {
  const title = /<title[^>]*>([\s\S]*?)<\/title>/i.exec(html)?.[1] ?? "";
  const body = html.replace(/<!--[\s\S]*?-->|<![a-z][^>]*>/gi, "").replace(new RegExp(`<(${SILENT})\\b[^>]*?(?:/>|>[\\s\\S]*?</\\1\\s*>)`, "gi"), "").replace(/<title[^>]*>[\s\S]*?<\/title>/gi, "");
  const lines = [];
  let [text, mark, pictures] = ["", "", []];
  const end = () => {
    const line = decode(text).replace(/\s+/g, " ").trim();
    // a sentence says the name its picture stands for
    if (line) lines.push(mark + line);
    else if (pictures.length) lines.push(mark + pictures.map((p) => `[${p}]`).join(" "));
    if (line || pictures.length) mark = "";
    [text, pictures] = ["", []];
  };
  for (const [tag, close, name] of body.matchAll(/<(\/?)([a-z][\w-]*)(?:"[^"]*"|'[^']*'|[^'">])*>|[^<]+|</gi)) {
    const el = name?.toLowerCase();
    if (!el) text += tag;
    else if (el === "br") text += "\n";
    else if (el === "img") {
      const what = attr(tag, "alt").trim() || decodeURIComponent(basename(attr(tag, "src").split(/[?#]/)[0]).replace(/%(?![0-9a-f]{2})/gi, "%25"));
      if (what && !what.startsWith("data:")) pictures.push(what);
    } else if (BLOCK.has(el)) {
      end();
      mark = close ? "" : /^h[1-6]$/.test(el) ? `${"#".repeat(Number(el[1]))} ` : el === "li" ? "- " : mark;
    }
  }
  end();
  return [`TITLE: ${decode(title).replace(/\s+/g, " ").trim()}`, ...lines].join("\n");
}

if (import.meta.main) {
  const files = process.argv.slice(2);
  if (!files.length) {
    console.error("bun .claude/skills/build-guide/page-text.mjs <page.html>...");
    process.exit(2);
  }
  console.log(files.map((f) => `===== ${basename(f)}\n${textOf(readFileSync(f, "utf8"))}`).join("\n\n"));
}
