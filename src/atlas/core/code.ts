// Atlas trees as links and codes: the official site's (pathofexile.com/atlas-skill-tree/<code>, and the same on
// Tencent's, Taiwan's and Kakao's sites), which poeplanner and the other planners import and export too. A code is
// the passive tree's URL format, base64 with `-` and `_`: version (4 bytes), class, ascendancy, then for version 4
// a fullscreen byte and the nodes to the end; from 5 the count of nodes and the nodes (2 bytes each), the cluster
// nodes; from 6 the chosen effects (an effect and its node, 2 bytes each).

export type Site = "official" | "tencent" | "taiwan" | "kakao";

export const SITES: { site: Site; host: string }[] = [
  { site: "official", host: "https://www.pathofexile.com" },
  { site: "tencent", host: "https://poe.game.qq.com" },
  { site: "taiwan", host: "https://pathofexile.tw" },
  { site: "kakao", host: "https://poe.kakaogames.com" },
];

/** The site of the realm a language plays on: Tencent's for Simplified Chinese, and so on. */
export function siteFor(language: string | null): Site {
  if (language === "zh-rCN") return "tencent";
  if (language === "zh-rTW") return "taiwan";
  if (language === "ko-KR") return "kakao";
  return "official";
}

export type Decoded = {
  nodes: number[];
  /** The effect chosen, by node. */
  choices: Record<number, number>;
};

const ALPHABET = "ABCDEFGHIJKLMNOPQRSTUVWXYZabcdefghijklmnopqrstuvwxyz0123456789+/";

function toBase64(bytes: number[]): string {
  let out = "";
  for (let i = 0; i < bytes.length; i += 3) {
    const [a, b, c] = [bytes[i]!, bytes[i + 1], bytes[i + 2]];
    const n = (a << 16) | ((b ?? 0) << 8) | (c ?? 0);
    out += ALPHABET[(n >> 18) & 63]! + ALPHABET[(n >> 12) & 63]!;
    out += b === undefined ? "=" : ALPHABET[(n >> 6) & 63]!;
    out += c === undefined ? "=" : ALPHABET[n & 63]!;
  }
  return out;
}

function fromBase64(text: string): number[] | undefined {
  const clean = text.replace(/-/g, "+").replace(/_/g, "/").replace(/=+$/, "");
  const out: number[] = [];
  let bits = 0;
  let value = 0;
  for (const ch of clean) {
    const v = ALPHABET.indexOf(ch);
    if (v < 0) return undefined;
    value = (value << 6) | v;
    bits += 6;
    if (bits >= 8) {
      bits -= 8;
      out.push((value >> bits) & 255);
    }
  }
  return out;
}

/** The code in `input`: a link of any of the sites (fullscreen or not, with a query or not), or the code alone. */
export function codeOf(input: string): string | undefined {
  const text = input.trim();
  const link = text.match(/atlas-skill-tree\/(?:[^/?#\s]+\/)?([A-Za-z0-9_\-+/=]+?)(?:[?#\s]|$)/);
  if (link) return link[1];
  if (/^[A-Za-z0-9_\-+/]+=*$/.test(text) && text.length >= 8) return text;
  return undefined;
}

/** The nodes and choices of a code or a link; undefined when it is neither. */
export function decode(input: string): Decoded | undefined {
  const code = codeOf(input);
  const b = code && fromBase64(code);
  if (!b || b.length < 7) return undefined;
  const version = ((b[0]! << 24) | (b[1]! << 16) | (b[2]! << 8) | b[3]!) >>> 0;
  if (version < 4 || version > 6) return undefined;
  const u16 = (i: number) => (b[i]! << 8) | b[i + 1]!;
  const nodes: number[] = [];
  const choices: Record<number, number> = {};
  if (version === 4) {
    for (let i = 7; i + 1 < b.length; i += 2) nodes.push(u16(i));
    return { nodes, choices };
  }
  let i = 6;
  const count = b[i++]!;
  for (let k = 0; k < count && i + 1 < b.length; k++, i += 2) nodes.push(u16(i));
  const clusters = b[i++] ?? 0;
  i += clusters * 2;
  if (version >= 6) {
    const chosen = b[i++] ?? 0;
    for (let k = 0; k < chosen && i + 3 < b.length; k++, i += 4) choices[u16(i + 2)] = u16(i);
  }
  return { nodes, choices };
}

/** The code of `nodes` with `choices` (version 6, as the official site writes it). */
export function encode(nodes: Iterable<number>, choices: Record<number, number> = {}): string {
  const list = [...new Set(nodes)].sort((a, b) => a - b).slice(0, 255);
  const kept = new Set(list);
  const chosen = Object.entries(choices)
    .map(([node, effect]) => [Number(node), effect] as const)
    .filter(([node]) => kept.has(node))
    .slice(0, 255);
  const bytes = [0, 0, 0, 6, 0, 0, list.length];
  for (const id of list) bytes.push((id >> 8) & 255, id & 255);
  bytes.push(0, chosen.length);
  for (const [node, effect] of chosen) bytes.push((effect >> 8) & 255, effect & 255, (node >> 8) & 255, node & 255);
  return toBase64(bytes).replace(/\+/g, "-").replace(/\//g, "_");
}

/** The link to `code` on `site`. */
export function linkOf(site: Site, code: string): string {
  const host = SITES.find((s) => s.site === site)!.host;
  return `${host}/atlas-skill-tree/${code}`;
}
