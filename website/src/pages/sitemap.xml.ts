// The site's pages for search engines, each with the same page in the other language.
import type { APIRoute } from "astro";
import { guidePath, guides, homePath, indexPath, LANGUAGES } from "../lib/guides";
import type { Language } from "../lib/copy";

export const GET: APIRoute = ({ site }) => {
  const url = (path: string) => new URL(path, site).href;
  const pages: { path: (l: Language) => string; date?: string }[] = [
    { path: homePath },
    { path: indexPath, date: guides.map((b) => b.checked).sort().at(-1) },
    ...guides.map((b) => ({ path: (l: Language) => guidePath(l, b.id), date: b.checked })),
  ];
  const links = (path: (l: Language) => string) => LANGUAGES.map((l) => `<xhtml:link rel="alternate" hreflang="${l}" href="${url(path(l))}"/>`).join("");
  const entries = pages.flatMap((p) => LANGUAGES.map((l) => `<url><loc>${url(p.path(l))}</loc>${p.date ? `<lastmod>${p.date}</lastmod>` : ""}${links(p.path)}</url>`));
  entries.push(`<url><loc>${url(`${import.meta.env.BASE_URL}privacy.html`)}</loc></url>`);
  return new Response(`<?xml version="1.0" encoding="UTF-8"?>\n<urlset xmlns="http://www.sitemaps.org/schemas/sitemap/0.9" xmlns:xhtml="http://www.w3.org/1999/xhtml">\n${entries.join("\n")}\n</urlset>\n`, { headers: { "content-type": "application/xml" } });
};
