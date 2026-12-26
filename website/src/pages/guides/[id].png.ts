// A guide's picture for a link's preview: its way through the passive tree, with no words in it.
import type { APIRoute } from "astro";
import sharp from "sharp";
import { Guide, guides } from "../../lib/guides";

export const getStaticPaths = () => guides.map((build) => ({ params: { id: build.id }, props: { build } }));

export const GET: APIRoute = async ({ props }) => {
  const [w, h] = [1200, 630];
  const s = new Guide(props.build, "en").tree(null, "start", w - 80, h - 60);
  const line = (d: string, color: string, width: number) => `<path d="${d}" fill="none" stroke="${color}" stroke-width="${width}" stroke-linecap="round"/>`;
  const svg = `<svg xmlns="http://www.w3.org/2000/svg" width="${w}" height="${h}">
<defs><radialGradient id="g" cx=".5" cy="0" r="1"><stop offset="0" stop-color="#2a3140"/><stop offset="1" stop-color="#07080a"/></radialGradient></defs>
<rect width="${w}" height="${h}" fill="url(#g)"/><rect x="14" y="14" width="${w - 28}" height="${h - 28}" fill="none" stroke="#6b522c" stroke-width="2"/>
<g transform="translate(40 ${Math.round((h - s.height) / 2)})">${line(s.around, "#3b3f49", 4)}${line(s.aroundBig, "#4a4f5b", 9)}${line(s.now, "#d8bd85", 4)}${line(s.nowDots, "#f0dcae", 11)}
${s.named.map((n) => `<circle cx="${n.x}" cy="${n.y}" r="12" fill="#140d05" stroke="#f0dcae" stroke-width="4"/>`).join("")}<circle cx="${s.start.x}" cy="${s.start.y}" r="13" fill="#8f1a14" stroke="#b18d4e" stroke-width="3"/></g></svg>`;
  return new Response(new Uint8Array(await sharp(Buffer.from(svg)).png({ palette: true }).toBuffer()), { headers: { "content-type": "image/png" } });
};
