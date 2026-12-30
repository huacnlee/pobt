// POBT in the browser as a part of the site, at `<base>app/`: the dev server serves the folder web/build.mjs made, and
// a build copies it into dist/app. With no such folder the site is as it is without it (src/lib/online.ts).
import { createReadStream, cpSync, existsSync, statSync } from 'node:fs';
import { extname, join, resolve, sep } from 'node:path';
import { fileURLToPath } from 'node:url';

/** The folder: `WEB_APP`, else what web/README.md builds. The site's commands run in website/. */
export const WEB_APP = resolve(process.env.WEB_APP ?? '../target/web-site');

const TYPES = {
  '.html': 'text/html; charset=utf-8', '.js': 'text/javascript', '.mjs': 'text/javascript', '.css': 'text/css', '.json': 'application/json',
  '.webmanifest': 'application/manifest+json', '.wasm': 'application/wasm', '.svg': 'image/svg+xml', '.png': 'image/png', '.jpg': 'image/jpeg',
  '.webp': 'image/webp', '.woff2': 'font/woff2', '.ttf': 'font/ttf', '.txt': 'text/plain; charset=utf-8',
};

/** @returns {import('astro').AstroIntegration} */
export const webApp = () => ({
  name: 'web-app',
  hooks: {
    'astro:server:setup': ({ server }) => {
      const at = `${server.config.base.replace(/\/$/, '')}/app`;
      server.middlewares.use((req, res, next) => {
        const path = decodeURIComponent(new URL(req.url ?? '/', 'http://localhost').pathname);
        if (!path.startsWith(`${at}/`)) return next();
        const file = join(WEB_APP, path.slice(at.length + 1) || 'index.html');
        if (!file.startsWith(WEB_APP + sep) || !existsSync(file) || !statSync(file).isFile()) return void res.writeHead(404).end();
        res.writeHead(200, { 'content-type': TYPES[extname(file)] ?? 'application/octet-stream', 'content-length': statSync(file).size, 'cache-control': 'no-cache' });
        createReadStream(file).pipe(res);
      });
    },
    'astro:build:done': ({ dir }) => {
      if (existsSync(join(WEB_APP, 'index.html'))) cpSync(WEB_APP, join(fileURLToPath(dir), 'app'), { recursive: true });
    },
  },
});
