import type { SiteLang, SitePageKey } from '../../shared/lib/site-pages.js';

interface MiningSection {
  title: string;
  text: string[];
}
interface MiningCopy {
  title: string;
  lead: string;
  imageAlt: string;
  planets: MiningSection;
  yields: MiningSection & {
    distance: string;
    round: (ship: string) => string;
    perHour: (ship: string) => string;
  };
  rivals: MiningSection;
  tips: { title: string; items: string[] };
  research: { title: string; text: string };
  more: { page: SitePageKey; hash?: string; text: string }[];
}

export const miningCopy: Record<SiteLang, MiningCopy> = {
  en: {
    title: 'A space mining game where the rocks run out',
    lead: "In Orion's Frontier your whole economy is flown in. Miners cut ore out of asteroids, haul it to your station and go back for more, even while you are offline. It is free and runs in the browser.",
    imageAlt: 'A Titan, the large mining ship, at work on an asteroid',
    planets: {
      title: 'Can you mine planets?',
      text: [
        'No. The game takes place in an asteroid belt, and asteroids are what you take apart. That changes more than the scenery: a planet would feed you forever, an asteroid holds a fixed amount and vanishes from the map once it is empty.',
        'So mining is a string of decisions instead of a building you upgrade. Which rock, how many miners, and where do they go next?',
      ],
    },
    yields: {
      title: 'What a miner hauls per hour',
      text: [
        'Distance matters most. A round trip is the flight out, the drilling and the flight home, so a close rock beats a rich one far away. These are the values for one ship without research, calculated from the numbers the game uses.',
      ],
      distance: 'Distance',
      round: (ship) => `${ship}, round trip`,
      perHour: (ship) => `${ship}, per hour`,
    },
    rivals: {
      title: 'Your neighbors mine the same rocks',
      text: [
        'You cannot reserve an asteroid. Everyone who finds it may mine it, and whoever arrives first loads first. Sending more miners empties it sooner, which is sometimes the point.',
        'The richest fields of rare kyber crystal and astatine lie where four sectors meet. That is also where you run into other players.',
      ],
    },
    tips: {
      title: 'How to get more out of it',
      items: [
        'Start with the closest asteroids and move outward only when they are gone.',
        'Upgrade the warehouse before you add miners. Cargo that does not fit is lost.',
        'Mine carbon, titanium and hydrogenium side by side, because almost everything costs more than one of them.',
        'Save for a Titan. Massive asteroids hold the most, and no other miner can work them.',
        'Found a colony next to a good field instead of flying far.',
      ],
    },
    research: {
      title: 'Research for miners',
      text: 'The Extraction branch is about hauling more and steering less. It counts for all your stations.',
    },
    more: [
      { page: 'guide', text: 'How the rest of the game works' },
      { page: 'ships', hash: '#miners', text: 'Mole and Titan with stats and costs' },
      { page: 'data', hash: '#research', text: 'Every research level in numbers' },
    ],
  },
  de: {
    title: 'Weltraum-Bergbau: Asteroiden statt Planeten abbauen',
    lead: "In Orion's Frontier wird deine ganze Wirtschaft eingeflogen. Miner schneiden Rohstoffe aus Asteroiden, bringen sie zur Station und fliegen wieder los, auch wenn du offline bist. Das Spiel ist kostenlos und läuft im Browser.",
    imageAlt: 'Ein Titan, das große Abbauschiff, bei der Arbeit an einem Asteroiden',
    planets: {
      title: 'Kann man hier Planeten abbauen?',
      text: [
        'Nein. Das Spiel spielt in einem Asteroidengürtel, und zerlegt werden Asteroiden. Das ändert mehr als die Kulisse: Ein Planet würde dich ewig versorgen, ein Asteroid hat einen festen Vorrat und verschwindet von der Karte, sobald er leer ist.',
        'Abbau ist deshalb kein Gebäude, das du hochstufst, sondern eine Reihe von Entscheidungen. Welcher Asteroid, wie viele Miner, und wohin danach?',
      ],
    },
    yields: {
      title: 'Was ein Miner pro Stunde bringt',
      text: [
        'Am wichtigsten ist die Entfernung. Eine Runde besteht aus Hinflug, Abbau und Rückflug, deshalb schlägt ein naher Asteroid oft einen reichen in der Ferne. Die Werte gelten für ein Schiff ohne Forschung und sind aus den Zahlen des Spiels berechnet.',
      ],
      distance: 'Entfernung',
      round: (ship) => `${ship}, eine Runde`,
      perHour: (ship) => `${ship}, pro Stunde`,
    },
    rivals: {
      title: 'Deine Nachbarn bauen dieselben Asteroiden ab',
      text: [
        'Reservieren kannst du keinen Asteroiden. Wer ihn findet, darf ihn abbauen, und wer zuerst ankommt, lädt zuerst. Mit mehr Minern ist er schneller leer, und manchmal ist genau das der Plan.',
        'Die reichsten Felder mit seltenem Kyber-Kristall und Astatine liegen dort, wo vier Sektoren aufeinandertreffen. Dort triffst du auch auf andere Spieler.',
      ],
    },
    tips: {
      title: 'So holst du mehr heraus',
      items: [
        'Fang mit den nächsten Asteroiden an und geh erst weiter nach draußen, wenn sie leer sind.',
        'Bau das Lager aus, bevor du mehr Miner baust. Was nicht hineinpasst, ist verloren.',
        'Bau Carbon, Titanium und Hydrogenium nebeneinander ab, denn fast alles kostet mehr als eine Ressource.',
        'Spar auf einen Titan. Massive Asteroiden haben den größten Vorrat, und kein anderer Miner schafft sie.',
        'Gründe lieber eine Kolonie neben einem guten Feld, statt weit zu fliegen.',
      ],
    },
    research: {
      title: 'Forschung für den Abbau',
      text: 'Im Zweig Extraction geht es darum, mehr zu liefern und weniger selbst zu steuern. Er gilt für alle deine Stationen.',
    },
    more: [
      { page: 'guide', text: 'So funktioniert der Rest des Spiels' },
      { page: 'ships', hash: '#miners', text: 'Mole und Titan mit Werten und Kosten' },
      { page: 'data', hash: '#research', text: 'Jede Forschungsstufe in Zahlen' },
    ],
  },
};
