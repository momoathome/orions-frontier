import type { SiteLang } from '../../shared/lib/site-pages.js';

/** Words the header, the footer and the closing call share. */
export const siteLabels = {
  en: {
    language: 'English',
    pages: 'Pages',
    menu: 'Menu',
    close: 'Close',
    guide: 'How to play',
    mining: 'Space mining',
    ships: 'Ships',
    data: 'Game data',
    compare: 'Like OGame?',
    login: 'Log in',
    play: 'Play',
    start: 'Start your station',
    allShips: 'All ships with stats and costs',
    requires: 'Requires',
    readGuide: 'Read how the game works',
    closing: 'The Belt is already being mined. Claim your first rock before your neighbors do.',
  },
  de: {
    language: 'Deutsch',
    pages: 'Seiten',
    menu: 'Menü',
    close: 'Schließen',
    guide: 'Anleitung',
    mining: 'Weltraum-Bergbau',
    ships: 'Schiffe',
    data: 'Spieldaten',
    compare: 'Die Stämme im All?',
    login: 'Login',
    play: 'Spielen',
    start: 'Station gründen',
    allShips: 'Alle Schiffe mit Werten und Kosten',
    requires: 'Braucht',
    readGuide: 'So funktioniert das Spiel im Detail',
    closing:
      'Im Orion-Gürtel wird schon abgebaut. Sichere dir deinen ersten Asteroiden, bevor es die Nachbarn tun.',
  },
} as const satisfies Record<SiteLang, Record<string, string>>;
