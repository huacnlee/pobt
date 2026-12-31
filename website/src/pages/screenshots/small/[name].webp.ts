// Each screenshot of public/screenshots at the width most pages show it, made as the site is built: replacing a
// screenshot is replacing its one file.
import { readdirSync } from "node:fs";
import { join } from "node:path";
import type { APIRoute } from "astro";
import sharp from "sharp";
import { SMALL } from "../../../lib/shots";

const FOLDER = join(process.cwd(), "public/screenshots");

export const getStaticPaths = () => readdirSync(FOLDER).filter((f) => f.endsWith(".webp")).map((f) => ({ params: { name: f.slice(0, -5) } }));

export const GET: APIRoute = async ({ params }) => {
  const image = await sharp(join(FOLDER, `${params.name}.webp`)).resize({ width: SMALL, withoutEnlargement: true }).webp({ quality: 82 }).toBuffer();
  return new Response(new Uint8Array(image), { headers: { "content-type": "image/webp" } });
};
