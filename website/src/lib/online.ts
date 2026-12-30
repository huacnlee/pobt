// POBT in the browser (web/), which the site has at `<base>app/`: astro.config.mjs serves and copies what
// `bun web/build.mjs target/web-site` made. A site built without it has no links to it.
import { existsSync } from "node:fs";
import { WEB_APP } from "../../web-app.mjs";

/** The address of the build editor in the browser; null when this site has none. */
export const ONLINE: string | null = existsSync(`${WEB_APP}/index.html`) ? `${import.meta.env.BASE_URL}app/` : null;
