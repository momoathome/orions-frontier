import { pageTitle } from './page-title.js';

export type SiteLang = 'en' | 'de';
export type SitePageKey = 'home' | 'guide' | 'mining' | 'ships' | 'data' | 'compare';

export interface SitePage {
  key: SitePageKey;
  lang: SiteLang;
  path: string;
  /** Whole title for search results and the tab. */
  title: string;
  description: string;
  /** Day of the last real change to the content, for sitemap.xml. */
  updated: string;
}

/**
 * The public pages, each in English and German. The router, the prerendered files, the sitemap and
 * the links between the languages all come from this list.
 */
export const sitePages: readonly SitePage[] = [
  {
    key: 'home',
    lang: 'en',
    path: '/',
    title: "Orion's Frontier: Free Idle Space Strategy Browser Game",
    description:
      'Free-to-play space strategy in one persistent world. Mine asteroids, build stations and raid rivals. An idle game with a war in it: your miners keep hauling while you are offline.',
    updated: '2027-01-01',
  },
  {
    key: 'home',
    lang: 'de',
    path: '/de',
    title: "Orion's Frontier: Kostenloses Weltraum-Browsergame",
    description:
      'Weltraum-Strategie für zwischendurch, free to play und ohne Download: Asteroiden abbauen, Stationen bauen, Rivalen angreifen. Wie im Idle Game läuft alles weiter, wenn du offline bist.',
    updated: '2027-01-01',
  },
  {
    key: 'guide',
    lang: 'en',
    path: '/guide',
    title: pageTitle('How to play: asteroid mining, stations and war'),
    description:
      'How asteroid mining, station building, scouting, sieges, salvage and alliances work, and what to do on your first evening.',
    updated: '2026-12-28',
  },
  {
    key: 'guide',
    lang: 'de',
    path: '/de/anleitung',
    title: pageTitle('Anleitung: Asteroiden, Stationen und Krieg'),
    description:
      'So funktionieren Asteroidenabbau, Stationsbau, Erkundung, Belagerung, Bergung und Allianzen. Dazu ein Plan für deinen ersten Abend.',
    updated: '2026-12-28',
  },
  {
    key: 'mining',
    lang: 'en',
    path: '/space-mining',
    title: pageTitle('Space mining game: asteroids, not planets'),
    description:
      'A free space mining game in the browser. What a miner hauls per hour at each distance, which research pays off and what happens when an asteroid runs dry.',
    updated: '2027-01-01',
  },
  {
    key: 'mining',
    lang: 'de',
    path: '/de/weltraum-bergbau',
    title: pageTitle('Weltraum-Bergbau: Asteroiden statt Planeten abbauen'),
    description:
      'Planeten abbauen im Browserspiel? Hier sind es Asteroiden. Was ein Miner je nach Entfernung pro Stunde bringt, welche Forschung sich lohnt und was passiert, wenn der Vorrat leer ist.',
    updated: '2027-01-01',
  },
  {
    key: 'ships',
    lang: 'en',
    path: '/ships',
    title: pageTitle('All ships with stats and costs'),
    description:
      'Attack, defense, cargo, speed, crew, build time and cost of every ship, from the Mole miner to the Reaper warship.',
    updated: '2026-12-28',
  },
  {
    key: 'ships',
    lang: 'de',
    path: '/de/schiffe',
    title: pageTitle('Alle Schiffe mit Werten und Kosten'),
    description:
      'Angriff, Verteidigung, Fracht, Tempo, Crew, Bauzeit und Kosten aller Schiffe, vom Miner Mole bis zum Kriegsschiff Reaper.',
    updated: '2026-12-28',
  },
  {
    key: 'data',
    lang: 'en',
    path: '/data',
    title: pageTitle('Game data: buildings, research, formulas'),
    description:
      'Costs, times, effects and requirements of every building, defense and research level, plus the formulas for flights, combat, loot and influence.',
    updated: '2026-12-28',
  },
  {
    key: 'data',
    lang: 'de',
    path: '/de/spieldaten',
    title: pageTitle('Spieldaten: Gebäude, Forschung, Formeln'),
    description:
      'Kosten, Zeiten, Wirkung und Voraussetzungen jeder Stufe von Gebäuden, Verteidigung und Forschung, dazu die Formeln für Flug, Kampf, Beute und Influence.',
    updated: '2026-12-28',
  },
  {
    key: 'compare',
    lang: 'en',
    path: '/compare',
    title: pageTitle('A game like OGame or Tribal Wars?'),
    description:
      'What will feel familiar if you know OGame or Tribal Wars, what works differently, and when the classics are the better choice.',
    updated: '2026-12-28',
  },
  {
    key: 'compare',
    lang: 'de',
    path: '/de/vergleich',
    title: pageTitle('Browsergame wie OGame? Die Stämme im All'),
    description:
      'Was dir aus Die Stämme und OGame bekannt vorkommt, was hier anders läuft und wann die Klassiker besser zu dir passen.',
    updated: '2027-01-01',
  },
];

export const sitePage = (key: SitePageKey, lang: SiteLang): SitePage => {
  const page = sitePages.find((entry) => entry.key === key && entry.lang === lang);
  if (!page) throw new Error(`no page ${key} in ${lang}`);
  return page;
};
