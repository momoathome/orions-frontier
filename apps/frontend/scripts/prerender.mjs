/** Last step of `npm run build`: one HTML file per address of the app, sitemap.xml and robots.txt. */
import { mkdir, readFile, rm, appendFile, writeFile } from 'node:fs/promises';
import { dirname, join } from 'node:path';
import { fileURLToPath, pathToFileURL } from 'node:url';

const root = join(dirname(fileURLToPath(import.meta.url)), '..');
const dist = join(root, 'dist');

// Some stores read these on import; a guest without settings is what the pages should show.
globalThis.localStorage = { getItem: () => null };
globalThis.location = new URL('http://localhost');

const { prerender, sitemap, sitemapUrl } = await import(
  pathToFileURL(join(root, 'node_modules/.prerender/prerender.js')).href
);
const template = await readFile(join(dist, 'index.html'), 'utf8');
const manifest = JSON.parse(await readFile(join(dist, '.vite/ssr-manifest.json'), 'utf8'));

const replaceOnce = (text, search, replacement) => {
  if (text.split(search).length !== 2) throw new Error(`index.html needs exactly one ${search}`);
  return text.replace(search, () => replacement);
};

for (const { path, lang, head, html, modules } of await prerender()) {
  // Vue leaves empty ones, which the CSP reports too.
  const markup = html.replaceAll(' style=""', '');
  const styled = markup.match(/<[^>]* style="/);
  if (styled) throw new Error(`${path}: the CSP blocks style attributes: ${styled[0]}`);
  // Styles and code of the lazy view, so the page looks right before any script runs.
  const assets = [...new Set(modules.flatMap((module) => manifest[module] ?? []))].flatMap(
    (file) =>
      template.includes(`"${file}"`)
        ? []
        : file.endsWith('.css')
          ? [`<link rel="stylesheet" crossorigin href="${file}">`]
          : file.endsWith('.js')
            ? [`<link rel="modulepreload" crossorigin href="${file}">`]
            : []
  );
  let page = replaceOnce(template, '<html lang="en">', `<html lang="${lang}">`);
  page = replaceOnce(page, "<title>Orion's Frontier</title>", head.join('\n    '));
  page = replaceOnce(page, '</head>', `${assets.join('\n    ')}\n  </head>`);
  page = replaceOnce(page, '<div id="app"></div>', `<div id="app">${markup}</div>`);
  const file = join(dist, path === '/' ? 'index.html' : `${path}.html`);
  await mkdir(dirname(file), { recursive: true });
  await writeFile(file, page);
}

await writeFile(join(dist, 'sitemap.xml'), sitemap());
await appendFile(join(dist, 'robots.txt'), `\nSitemap: ${sitemapUrl}\n`);
await rm(join(dist, '.vite'), { recursive: true });
