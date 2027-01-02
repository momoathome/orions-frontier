import { spacecrafts } from '@orions-frontier/game-config';
import type { SiteLang, SitePageKey } from '../../shared/lib/site-pages.js';
import type { ShowcaseCopy } from '../achievements/index.js';
import type { MapMessage } from './star-map.js';

interface Card {
  title: string;
  alt: string;
  text: string;
  fact: string;
}
export interface FrontierCopy {
  title: string;
  lead: string;
  expand: Card;
  ally: Card;
  research: Card;
  /** Names what the visitor can do on the map and what came of it. */
  map: {
    label: string;
    sectors: string;
    colonies: string;
    allies: string;
    explore: string;
    exploreSector: (sector: string) => string;
    found: string;
    settled: string;
    ally: string;
    allyWith: (station: string) => string;
    allied: string;
    warpOff: string;
    warpOn: string;
    messages: Record<MapMessage, (name: string) => string>;
  };
}
interface LandingCopy {
  kind: string;
  claim: string;
  lead: string;
  sceneAlt: string;
  pause: string;
  resume: string;
  loop: { title: string; back: string; mine: Card; build: Card; raid: Card; salvage: Card };
  doom: [string, string, string];
  frontier: FrontierCopy;
  /** The medals keep their English names from the game. */
  medals: ShowcaseCopy;
  schedule: {
    title: string;
    lead: string;
    chart: string;
    capacity: string;
    checkIn: string;
    full: (hours: string) => string;
    fine: string;
    chartAlt: (interval: string) => string;
    rows: { hours: number; when: string; what: string }[];
  };
  faq: {
    title: string;
    items: { question: string; answer: string; more?: { page: SitePageKey; text: string } }[];
  };
}

export const landingCopy: Record<SiteLang, LandingCopy> = {
  en: {
    kind: 'Free space strategy browser game',
    claim: 'Claim asteroids, build stations, burn rival ones down.',
    lead: "One persistent world, shared by everyone. Your miners keep hauling while you're offline. You decide where they dig, whom to raid and whom to trust.",
    sceneAlt:
      'A space station at the edge of an asteroid belt, mining ships flying home to its dock',
    pause: 'Pause motion',
    resume: 'Play motion',
    loop: {
      title: 'How a station grows',
      back: 'salvage pays for the next build',
      mine: {
        title: 'Mine',
        alt: 'A Mole cutting into an asteroid with a ring of lasers',
        text: 'Send Moles to asteroids near your station. Each round trip hauls 100 of whatever the rock holds.',
        fact: 'About 15 min per round trip',
      },
      build: {
        title: 'Build',
        alt: 'A station core',
        text: 'Spend the haul on the core, the warehouse and the shipyard. A bigger warehouse lets you stay away longer.',
        fact: 'Core level 3',
      },
      raid: {
        title: 'Raid',
        alt: 'A Javelin assault fighter',
        text: "Send fighters and bombers at a neighbor's station. Bombers that survive a won battle shoot levels off its buildings until the Core falls.",
        fact: 'New players start with 24 h of protection',
      },
      salvage: {
        title: 'Salvage',
        alt: 'A Collector salvage ship',
        text: 'Battles leave debris behind, and old wrecks drift in most sectors. Send Collectors to mine them and haul it home.',
        fact: 'Anyone in scanner range can claim it',
      },
    },
    doom: [
      "Stations aren't captured.",
      "They're destroyed.",
      'Found a second one before your neighbors come for the first.',
    ],
    frontier: {
      title: 'Beyond the first station',
      lead: 'The map grows where players push into it. Spread out, find allies and out-research your rivals.',
      expand: {
        title: 'Expand',
        alt: 'A Settler colony ship',
        text: 'Voyager drones chart unknown sectors. A Settler carries your cargo to a free slot and becomes the new station.',
        fact: 'Up to 10 colonies',
      },
      ally: {
        title: 'Ally',
        alt: 'A Sentinel fighter',
        text: "Join forces with up to 20 commanders. Station fighters at an ally's base, share your scanner radar, sign pacts or declare war.",
        fact: 'Allies cannot attack each other',
      },
      research: {
        title: 'Research',
        alt: 'A research laboratory',
        text: 'Four branches, five tiers. Warp Drive halves flight times, Siege Doctrine hits harder, Point Defense holds the line.',
        fact: 'Counts for every station you own',
      },
      map: {
        label: 'Star map to try out',
        sectors: 'Sectors',
        colonies: 'Colonies',
        allies: 'Allies',
        explore: 'Explore a sector',
        exploreSector: (sector) => `Explore sector ${sector}`,
        found: 'Found a colony',
        settled: 'Everything settled',
        ally: 'Form an alliance',
        allyWith: (station) => `Ally with ${station}`,
        allied: 'All neighbors are allies',
        warpOff: 'Switch on Warp Drive',
        warpOn: 'Warp Drive is on',
        messages: {
          start: () => 'This is your station. Click the fog to send a Voyager.',
          drone: () => 'Voyager on its way.',
          sector: () => 'New sector on the map. There is more in the fog.',
          slot: () => 'New sector. The green ring is a free slot for a colony.',
          neighbor: (name) => `You found a neighbor: ${name}. Ally with the station.`,
          charted: () => 'The whole map is charted.',
          settler: () => 'The Settler is on its way. It becomes the station itself.',
          colony: (name) => `Colony ${name} is up. Freighters supply it from now on.`,
          radar: (name) => `${name} is your ally and shares its radar with you.`,
          pact: (name) => `${name} is your ally. Your fighters protect each other.`,
          searching: () => 'No other neighbor in sight yet. A Voyager is looking.',
          warpOn: () => 'Warp Drive on: flights take half as long.',
          warpOff: () => 'Warp Drive off.',
        },
      },
    },
    medals: {
      title: 'Some milestones go off like a supernova',
      lead: (lines, feats) =>
        `${lines} achievements in five tiers, plus ${feats} feats. Pick a medal and set one off, with sound.`,
      tiers: 'five tiers',
      earnTitle: 'Earn these three right here',
      earned: (count) => `${count} of 3 earned`,
      allEarned: 'All three done. Time for a station of your own.',
      how: {
        into_the_dark: 'Send a Voyager into an unknown sector.',
        new_horizons: 'Found a colony on a free slot.',
        warp_speed: 'Switch on Warp Drive and let a ship fly.',
      },
      replay: 'Earned. Click to set it off.',
      unlocked: (name) => `${name} earned`,
      celebrate: 'Click to set off your medal',
      start: 'Start your station',
      back: 'Back',
    },
    schedule: {
      title: 'Play on your schedule',
      lead: 'Orders run on their own, online or not. Your warehouse decides how long you can stay away before cargo goes to waste.',
      chart: 'A day at your warehouse',
      capacity: 'capacity',
      checkIn: 'Check in every',
      full: (hours) => `Full for ${hours} h, cargo lost`,
      fine: 'Nothing goes to waste',
      chartAlt: (interval) => `Warehouse fill over 24 hours when checking in every ${interval}`,
      rows: [
        {
          hours: 0.5,
          when: 'Every 10–30 min',
          what: 'Raids, quick rebuilds, rerouting miners',
        },
        {
          hours: 3,
          when: 'Every 2–4 h',
          what: 'New targets when an asteroid runs dry, mid-size upgrades',
        },
        {
          hours: 12,
          when: 'Once or twice a day',
          what: 'Long upgrades and a warehouse that lasts the night',
        },
      ],
    },
    faq: {
      title: 'Before you start',
      items: [
        {
          question: 'What kind of game is it?',
          answer:
            'A space strategy game with base building. You run a mining economy, raise stations and fleets, and share one galaxy with every other player.',
        },
        {
          question: 'Can I mine planets?',
          answer:
            'No, asteroids. Each one holds a limited supply, so you keep looking for the next, and so do your neighbors.',
          more: { page: 'mining', text: 'How space mining works' },
        },
        {
          question: 'Is it free to play?',
          answer: 'Yes, the game is F2P. All you need is an account.',
        },
        {
          question: 'Do I have to download anything?',
          answer:
            'No. It runs in any current browser. Phones open it too, but the map is made for a larger screen.',
        },
        {
          question: 'Is it an idle game?',
          answer:
            'Half of it. Whatever you ordered goes on while you are offline: mining, building, research and flights. Raids on you as well, so do not leave your defense for last.',
          more: { page: 'guide', text: 'How the game works' },
        },
        {
          question: 'Is it like OGame or Tribal Wars?',
          answer:
            'The slow war between neighbors is similar. The economy is not: asteroids run out, and stations are destroyed instead of captured.',
          more: { page: 'compare', text: 'The full comparison' },
        },
        {
          question: 'Which ships are there?',
          answer: `${spacecrafts.length} so far, from the small Mole miner to capital ships like the Reaper.`,
          more: { page: 'ships', text: 'All ships with stats and costs' },
        },
        {
          question: 'Why Orion?',
          answer:
            "The game is set in Orion's Belt, the three stars in our logo. It has nothing to do with other games that carry Orion in their name.",
        },
      ],
    },
  },
  de: {
    kind: 'Kostenloses Weltraum-Browsergame',
    claim: 'Asteroiden sichern, Stationen bauen, Rivalen vernichten.',
    lead: 'Eine persistente Welt für alle. Deine Miner liefern weiter, während du offline bist. Du entscheidest, wo sie abbauen, wen du überfällst und wem du traust.',
    sceneAlt:
      'Eine Raumstation am Rand eines Asteroidengürtels, Abbauschiffe fliegen zurück in ihr Dock',
    pause: 'Bewegung anhalten',
    resume: 'Bewegung abspielen',
    loop: {
      title: 'So wächst eine Station',
      back: 'Bergung bezahlt den nächsten Ausbau',
      mine: {
        title: 'Abbauen',
        alt: 'Eine Mole schneidet mit einem Ring aus Lasern in einen Asteroiden',
        text: 'Schick Moles zu Asteroiden in der Nähe. Jede Runde bringt 100 Einheiten von dem, was dort zu holen ist.',
        fact: 'Etwa 15 min pro Runde',
      },
      build: {
        title: 'Ausbauen',
        alt: 'Der Kern einer Station',
        text: 'Investiere in Kern, Lager und Werft. Je größer das Lager, desto länger kannst du wegbleiben.',
        fact: 'Core Stufe 3',
      },
      raid: {
        title: 'Angreifen',
        alt: 'Ein Angriffsjäger vom Typ Javelin',
        text: 'Schick Jäger und Bomber zur Station eines Nachbarn. Bomber schießen mit jedem Sieg Stufen von ihren Gebäuden ab, bis der Core fällt.',
        fact: '24 h Schutz für neue Spieler',
      },
      salvage: {
        title: 'Bergen',
        alt: 'Ein Bergungsschiff vom Typ Collector',
        text: 'Kämpfe hinterlassen Trümmer, und in den meisten Sektoren treiben alte Wracks. Collectors holen heraus, was noch zu holen ist.',
        fact: 'Für jeden in Scannerreichweite',
      },
    },
    doom: [
      'Stationen werden nicht erobert.',
      'Sie werden zerstört.',
      'Gründe eine zweite, bevor die Nachbarn deine erste holen.',
    ],
    frontier: {
      title: 'Mehr als eine Station',
      lead: 'Die Karte wächst dort, wo Spieler vorstoßen. Breite dich aus, such dir Verbündete und forsche schneller als deine Rivalen.',
      expand: {
        title: 'Ausbreiten',
        alt: 'Ein Kolonieschiff vom Typ Settler',
        text: 'Voyager-Drohnen erkunden unbekannte Sektoren. Ein Settler bringt deine Fracht zu einem freien Platz und wird zur neuen Station.',
        fact: 'Bis zu 10 Kolonien',
      },
      ally: {
        title: 'Verbünden',
        alt: 'Ein Jäger vom Typ Sentinel',
        text: 'Bis zu 20 Spieler bilden eine Allianz. Schützt euch mit stationierten Jägern, teilt euer Radar, schließt Pakte oder erklärt Krieg.',
        fact: 'Verbündete greifen sich nicht an',
      },
      research: {
        title: 'Forschen',
        alt: 'Ein Forschungslabor',
        text: 'Vier Zweige, fünf Stufen. Der Warp-Antrieb halbiert Flugzeiten, andere Technologien stärken Belagerung oder Verteidigung.',
        fact: 'Gilt für alle deine Stationen',
      },
      map: {
        label: 'Sternenkarte zum Ausprobieren',
        sectors: 'Sektoren',
        colonies: 'Kolonien',
        allies: 'Verbündete',
        explore: 'Sektor erkunden',
        exploreSector: (sector) => `Sektor ${sector} erkunden`,
        found: 'Kolonie gründen',
        settled: 'Alles besiedelt',
        ally: 'Bündnis schließen',
        allyWith: (station) => `Mit ${station} verbünden`,
        allied: 'Alle Nachbarn verbündet',
        warpOff: 'Warp-Antrieb einschalten',
        warpOn: 'Warp-Antrieb läuft',
        messages: {
          start: () => 'Das ist deine Station. Klick auf den Nebel und schick eine Voyager los.',
          drone: () => 'Voyager unterwegs.',
          sector: () => 'Neuer Sektor auf der Karte. Weiter geht es im Nebel.',
          slot: () => 'Neuer Sektor. Der grüne Ring ist ein freier Platz für eine Kolonie.',
          neighbor: (name) => `Nachbar entdeckt: ${name}. Verbünde dich mit der Station.`,
          charted: () => 'Die ganze Karte ist erkundet.',
          settler: () => 'Der Settler ist unterwegs. Er wird selbst zur Station.',
          colony: (name) => `Kolonie ${name} steht. Frachter versorgen sie ab jetzt.`,
          radar: (name) => `${name} ist verbündet und teilt sein Radar mit dir.`,
          pact: (name) => `${name} ist verbündet. Eure Jäger schützen euch gegenseitig.`,
          searching: () => 'Noch kein weiterer Nachbar in Sicht. Eine Voyager sucht.',
          warpOn: () => 'Warp-Antrieb an: Flüge dauern nur noch halb so lange.',
          warpOff: () => 'Warp-Antrieb aus.',
        },
      },
    },
    medals: {
      title: 'Manche Erfolge gehen hoch wie eine Supernova',
      lead: (lines, feats) =>
        `${lines} Erfolge in fünf Stufen, dazu ${feats} besondere Taten. Such dir eine Medaille aus und zünde sie, mit Ton. Die Namen sind Englisch wie im Spiel.`,
      tiers: 'fünf Stufen',
      earnTitle: 'Diese drei verdienst du dir gleich hier',
      earned: (count) => `${count} von 3 verdient`,
      allEarned: 'Alle drei geschafft. Zeit für die eigene Station.',
      how: {
        into_the_dark: 'Schick eine Voyager in einen unbekannten Sektor.',
        new_horizons: 'Gründe eine Kolonie auf einem freien Platz.',
        warp_speed: 'Schalte den Warp-Antrieb ein und lass ein Schiff fliegen.',
      },
      replay: 'Verdient. Klick zum Zünden.',
      unlocked: (name) => `${name} verdient`,
      celebrate: 'Klick und zünde deine Medaille',
      start: 'Station gründen',
      back: 'Zurück',
    },
    schedule: {
      title: 'Auch für zwischendurch',
      lead: 'Fünf Minuten reichen, um neue Aufträge zu geben. Den Rest erledigt das Spiel, online wie offline. Dein Lager bestimmt, wie lange du wegbleiben kannst, bevor Fracht verloren geht.',
      chart: 'Ein Tag in deinem Lager',
      capacity: 'Kapazität',
      checkIn: 'Reinschauen alle',
      full: (hours) => `${hours} h voll, Fracht verloren`,
      fine: 'Nichts geht verloren',
      chartAlt: (interval) => `Füllstand des Lagers über 24 Stunden, reinschauen alle ${interval}`,
      rows: [
        {
          hours: 0.5,
          when: 'Alle 10–30 min',
          what: 'Überfälle, kurze Ausbauten, Miner umleiten',
        },
        {
          hours: 3,
          when: 'Alle 2–4 h',
          what: 'Neue Ziele, wenn ein Asteroid leer ist, mittlere Ausbauten',
        },
        {
          hours: 12,
          when: '1–2× am Tag',
          what: 'Lange Ausbauten und ein Lager, das die Nacht durchhält',
        },
      ],
    },
    faq: {
      title: 'Bevor du loslegst',
      items: [
        {
          question: 'Was für ein Spiel ist das?',
          answer:
            'Ein Weltraum-Strategiespiel mit Aufbau. Du baust Rohstoffe ab, errichtest Stationen und Flotten und teilst dir eine Galaxie mit allen anderen Spielern.',
        },
        {
          question: 'Kann ich Planeten abbauen?',
          answer:
            'Nein, Asteroiden. Jeder hat einen begrenzten Vorrat, also suchst du immer wieder den nächsten, und deine Nachbarn auch.',
          more: { page: 'mining', text: 'So funktioniert der Weltraum-Bergbau' },
        },
        {
          question: 'Ist das Spiel kostenlos?',
          answer: 'Ja, es ist free to play (F2P). Du brauchst nur ein Konto.',
        },
        {
          question: 'Muss ich etwas herunterladen?',
          answer:
            'Nein, es läuft in jedem aktuellen Browser. Auf dem Handy öffnet es sich auch, die Karte ist aber für größere Bildschirme gemacht.',
        },
        {
          question: 'Gibt es das Spiel auf Deutsch?',
          answer:
            'Noch nicht. Diese Seiten und die Anleitung sind auf Deutsch, die Oberfläche im Spiel ist auf Englisch.',
        },
        {
          question: 'Ist das ein Idle Game?',
          answer:
            'Zur Hälfte. Was du beauftragt hast, läuft weiter, während du offline bist: Abbau, Ausbau, Forschung und Flüge. Angriffe auf dich allerdings auch, also vergiss die Verteidigung nicht.',
          more: { page: 'guide', text: 'So funktioniert das Spiel' },
        },
        {
          question: 'Ist das Die Stämme im All?',
          answer:
            'Der lange Krieg unter Nachbarn ist ähnlich. Die Wirtschaft nicht: Asteroiden gehen zur Neige, und Stationen werden zerstört statt erobert.',
          more: { page: 'compare', text: 'Der ganze Vergleich, auch mit OGame' },
        },
        {
          question: 'Welche Schiffe gibt es?',
          answer: `Bisher ${spacecrafts.length}, vom kleinen Miner Mole bis zu Großkampfschiffen wie dem Reaper.`,
          more: { page: 'ships', text: 'Alle Schiffe mit Werten und Kosten' },
        },
        {
          question: 'Warum Orion?',
          answer:
            'Das Spiel spielt im Oriongürtel, den drei Sternen in unserem Logo. Mit anderen Spielen, die Orion im Namen tragen, hat es nichts zu tun.',
        },
      ],
    },
  },
};
