import { createSSRApp } from 'vue';
import { renderToString, type SSRContext } from 'vue/server-renderer';
import App from './App.vue';
import { router } from './router/index.js';
import { pageTitle } from './shared/lib/page-title.js';
import { sitePage, sitePages, type SitePage } from './shared/lib/site-pages.js';

/** Entry of the prerender build; scripts/prerender.mjs writes what it returns. */

const origin = import.meta.env.VITE_API_URL || 'http://localhost:4173';
const url = (path: string) => new URL(path, origin).href;

const escape = (text: string) =>
  text.replaceAll('&', '&amp;').replaceAll('"', '&quot;').replaceAll('<', '&lt;');
const meta = (key: 'name' | 'property', name: string, content: string) =>
  `<meta ${key}="${name}" content="${escape(content)}" />`;

const linkPreview = (title: string, description: string) => [
  `<title>${escape(title)}</title>`,
  meta('name', 'description', description),
  meta('property', 'og:type', 'website'),
  meta('property', 'og:site_name', "Orion's Frontier"),
  meta('property', 'og:title', title),
  meta('property', 'og:description', description),
  meta('property', 'og:image', url('/og.jpg')),
  meta('property', 'og:image:width', '1200'),
  meta('property', 'og:image:height', '630'),
  meta('property', 'og:image:alt', 'A space station at the edge of an asteroid belt'),
  meta('name', 'twitter:card', 'summary_large_image'),
];

/** Data, not code, so the CSP lets it stand inline. */
const jsonLd = (data: object) => {
  const json = JSON.stringify({ '@context': 'https://schema.org', ...data });
  return `<script type="application/ld+json">${json.replaceAll('<', '\\u003c')}</script>`;
};

/** The path search results may show instead of the bare address. */
function breadcrumbs(page: SitePage) {
  const item = (position: number, name: string, path: string) => ({
    '@type': 'ListItem',
    position,
    name,
    item: url(path),
  });
  return jsonLd({
    '@type': 'BreadcrumbList',
    itemListElement: [
      item(1, "Orion's Frontier", sitePage('home', page.lang).path),
      item(2, page.title.replace(" · Orion's Frontier", ''), page.path),
    ],
  });
}

/** schema.org facts about the front page and the game. No ratings: there are none to report. */
function structuredData(page: SitePage) {
  const website = {
    '@type': 'WebSite',
    '@id': url('/#website'),
    name: "Orion's Frontier",
    alternateName: ['Orions Frontier', 'Orion Frontier'],
    url: url('/'),
  };
  const game = {
    '@type': ['VideoGame', 'WebApplication'],
    '@id': url('/#game'),
    name: "Orion's Frontier",
    url: url(page.path),
    description: page.description,
    image: url('/og.jpg'),
    genre: ['Strategy', 'Idle', 'Space'],
    applicationCategory: 'GameApplication',
    operatingSystem: 'Any',
    gamePlatform: 'Web browser',
    playMode: 'https://schema.org/MultiPlayer',
    inLanguage: 'en',
    isAccessibleForFree: true,
    offers: { '@type': 'Offer', price: 0, priceCurrency: 'EUR' },
  };
  return jsonLd({ '@graph': [website, game] });
}

function siteHead(page: SitePage): string[] {
  const versions = sitePages.filter(({ key }) => key === page.key);
  return [
    ...linkPreview(page.title, page.description),
    meta('name', 'robots', 'max-image-preview:large'),
    meta('property', 'og:url', url(page.path)),
    meta('property', 'og:locale', page.lang === 'de' ? 'de_DE' : 'en_US'),
    `<link rel="canonical" href="${url(page.path)}" />`,
    ...versions.map(
      ({ lang, path }) => `<link rel="alternate" hreflang="${lang}" href="${url(path)}" />`
    ),
    ...versions
      .filter(({ lang }) => lang === 'en')
      .map(({ path }) => `<link rel="alternate" hreflang="x-default" href="${url(path)}" />`),
    page.key === 'home' ? structuredData(page) : breadcrumbs(page),
  ];
}

export interface PrerenderedPage {
  path: string;
  lang: string;
  head: string[];
  /** Empty for the app's own pages, which only start in the browser. */
  html: string;
  /** Source files of the components in `html`, for the manifest of the client build. */
  modules: string[];
}

async function renderSitePage(page: SitePage): Promise<PrerenderedPage> {
  const app = createSSRApp(App);
  app.use(router);
  await router.push(page.path);
  await router.isReady();
  const context: SSRContext & { modules?: Set<string> } = {};
  const html = await renderToString(app, context);
  return {
    path: page.path,
    lang: page.lang,
    head: siteHead(page),
    html,
    modules: [...(context.modules ?? [])],
  };
}

/** One entry per address of the app. What is not in here is a 404. */
export async function prerender(): Promise<PrerenderedPage[]> {
  const pages: PrerenderedPage[] = [];
  // One after another: they share the router.
  for (const page of sitePages) pages.push(await renderSitePage(page));
  for (const { path, meta: route } of router.getRoutes()) {
    // Without a file the server answers like for any unknown address; the error page starts the app.
    if (route.page || path.startsWith('/admin')) continue;
    pages.push({
      // The catch-all route becomes the error page.
      path: path.includes(':') ? '/404' : path,
      lang: 'en',
      head: [
        ...linkPreview(pageTitle(route.title), sitePages[0]?.description ?? ''),
        meta('name', 'robots', 'noindex'),
      ],
      html: '',
      modules: [],
    });
  }
  return pages;
}

/** Only pages worth finding; the languages are linked in the pages themselves. */
export const sitemap = () =>
  [
    '<?xml version="1.0" encoding="UTF-8"?>',
    '<urlset xmlns="http://www.sitemaps.org/schemas/sitemap/0.9">',
    ...sitePages.map(
      ({ path, updated }) => `  <url><loc>${url(path)}</loc><lastmod>${updated}</lastmod></url>`
    ),
    '</urlset>',
    '',
  ].join('\n');

export const sitemapUrl = url('/sitemap.xml');
