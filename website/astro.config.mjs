import { defineConfig } from 'astro/config';
import { rename, rm } from 'node:fs/promises';
import { fileURLToPath } from 'node:url';
import { webApp } from './web-app.mjs';

/** Pages named `<name>.html.astro` are served as the file `<name>.html`: Astro, with `trailingSlash: 'always'`, writes
 * them as `<name>.html/index.html`, so this moves each up a level once the site is built. */
const htmlFiles = (names) => ({
  name: 'html-files',
  hooks: {
    'astro:build:done': async ({ dir }) => {
      for (const name of names) {
        const folder = fileURLToPath(new URL(`${name}/`, dir));
        const tmp = fileURLToPath(new URL(`${name}.tmp`, dir));
        await rename(`${folder}index.html`, tmp);
        await rm(folder, { recursive: true });
        await rename(tmp, fileURLToPath(new URL(name, dir)));
      }
    },
  },
});

export default defineConfig({
  site: process.env.SITE_URL ?? 'https://huacnlee.github.io',
  base: process.env.BASE_PATH ?? '/pobt',
  trailingSlash: 'always',
  integrations: [htmlFiles(['privacy.html']), webApp()],
  devToolbar: { enabled: false },
  // The site's own tsconfig: Vite would otherwise find the app's one directory up, which extends .nsh/tsconfig.json,
  // a file `nsh check` generates and git ignores.
  vite: { tsconfig: 'tsconfig.json' },
});
