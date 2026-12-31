// The site's display fonts (src/fonts), cut down to the glyphs its headings, buttons and names use:
//   Alegreya SC, for Latin, from the npm package @fontsource/alegreya-sc
//   Noto Serif SC SemiBold, for Chinese, from google/fonts, kept in ../target/fonts
// Both under the SIL Open Font License 1.1, whose texts are beside the fonts. Run `bun fonts.mjs` after the Chinese of
// a heading, a guide's name or a chapter's changes; until then a character not in the font shows in the system's serif.
import { copyFileSync, existsSync, mkdirSync, readFileSync, writeFileSync } from 'node:fs';
import subsetFont from 'subset-font';
import { copy } from './src/lib/copy.ts';
import { guideCopy } from './src/lib/guide-copy.ts';
import { Guide, guides } from './src/lib/guides.ts';
import { onlineCopy } from './src/lib/online-copy.ts';

const SOURCE = 'https://raw.githubusercontent.com/google/fonts/main/ofl/notoserifsc/';
const CACHE = '../target/fonts/';
const OUT = 'src/fonts/';
/** The longest text taken for a heading or a button: what is longer is set in the body's face. */
const SHORT = 26;

const texts = (x) => (typeof x === 'string' ? [x] : x && typeof x === 'object' ? Object.values(x).flatMap(texts) : []);
const chinese = (list) => new Set(list.flatMap((s) => [...s]).filter((c) => c >= '\u2e80'));
const short = (x) => texts(x).filter((s) => s.length <= SHORT);

async function source(file, name) {
  if (!existsSync(CACHE + name)) {
    mkdirSync(CACHE, { recursive: true });
    const answer = await fetch(SOURCE + file);
    if (!answer.ok) throw new Error(`${file}: ${answer.status}`);
    writeFileSync(CACHE + name, Buffer.from(await answer.arrayBuffer()));
  }
  return CACHE + name;
}
async function write(file, font, text, options = {}) {
  const made = await subsetFont(font, text, { targetFormat: 'woff2', ...options });
  writeFileSync(OUT + file, made);
  console.log(file, `${[...text].length} glyphs`, `${(made.length / 1024).toFixed(1)} KB`);
}

mkdirSync(OUT, { recursive: true });
const from = 'node_modules/@fontsource/alegreya-sc/';
const latin = Array.from({ length: 0x7e - 0x20 + 1 }, (_, i) => String.fromCharCode(0x20 + i)).join('') + '\u00a0·×éöüñ–—‘’“”…‹›';
for (const weight of [500, 700]) await write(`alegreya-sc-${weight}.woff2`, readFileSync(`${from}files/alegreya-sc-latin-${weight}-normal.woff2`), latin);
copyFileSync(`${from}LICENSE`, `${OUT}alegreya-sc-OFL.txt`);

const zh = 'zh-CN';
const own = guides.map((b) => new Guide(b, zh));
const home = chinese([...short(copy[zh]), ...short(onlineCopy[zh]), ...own.map((g) => g.words(g.b.name)), ...Object.values(guideCopy[zh].game), guideCopy[zh].guides]);
const guide = chinese([...short(guideCopy[zh]), guideCopy[zh].indexTitle, ...own.flatMap((g) => [g.cls(g.b.class), g.cls(g.b.ascendancy), ...g.b.stages.map((s) => g.words(s.name))])]);
const noto = readFileSync(await source('NotoSerifSC%5Bwght%5D.ttf', 'NotoSerifSC-wght.ttf'));
copyFileSync(await source('OFL.txt', 'OFL.txt'), `${OUT}noto-serif-sc-OFL.txt`);
const rest = [...guide].filter((c) => !home.has(c));
const range = (list) => list.map((c) => c.codePointAt(0)).sort((a, b) => a - b).map((n) => `U+${n.toString(16)}`).join(',');
const faces = [];
for (const [name, list] of [['home', [...home]], ['guides', rest]]) {
  await write(`noto-serif-sc-${name}.woff2`, noto, list.join(''), { variationAxes: { wght: 600 } });
  faces.push(`@font-face { font-family: 'POBT Han'; font-weight: 400 700; font-display: swap; src: url('./noto-serif-sc-${name}.woff2') format('woff2'); unicode-range: ${range(list)}; }`);
}
writeFileSync(`${OUT}han.css`, `/* Made by fonts.mjs. A page loads a file only for a character of it. */\n${faces.join('\n')}\n`);
