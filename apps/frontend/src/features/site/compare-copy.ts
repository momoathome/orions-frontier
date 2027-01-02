import type { SiteLang } from '../../shared/lib/site-pages.js';

interface CompareCopy {
  title: string;
  lead: string;
  same: { title: string; items: string[] };
  table: { title: string; topic: string; classic: string; rows: [string, string, string][] };
  sections: { title: string; text: string[] }[];
  note: string;
}

/**
 * known-limit: only well-known basics of the other games, no version details; recheck when one of
 * them changes its core rules.
 */
export const compareCopy: Record<SiteLang, CompareCopy> = {
  en: {
    title: 'A game like OGame or Tribal Wars? In part.',
    lead: "Orion's Frontier grew out of a love for the classic browser games. The long war between neighbors comes from Tribal Wars, the fleets and debris fields from OGame. The economy works like neither of them.",
    same: {
      title: 'What you will recognize',
      items: [
        'One shared world that keeps running while you are away.',
        'Upgrades and ships that take real time, so planning beats clicking.',
        'Raids on neighbors, scouting before you strike and fleets you would rather not leave at home.',
        'Alliances that decide who survives in the long run.',
        'It runs in the browser. There is nothing to install.',
      ],
    },
    table: {
      title: 'What works differently',
      topic: 'Topic',
      classic: 'The classics',
      rows: [
        [
          'Income',
          'Buildings on your planet or in your village produce resources by themselves.',
          'You send miners to asteroids with a limited supply. When a rock is empty, you need the next one, and so do your neighbors.',
        ],
        [
          'Map',
          'OGame lists solar systems by coordinates. Tribal Wars shows villages on a grid.',
          'A live map. Every miner, fleet and freighter in sight flies across it, and beyond your scanner lies fog.',
        ],
        [
          'Losing a base',
          'In Tribal Wars, noblemen lower the loyalty of a village until it changes hands.',
          'Bombers shoot levels off the buildings. Once more than half of them are gone, a strong hit on the Core destroys the station. Nobody inherits it, everybody can salvage the debris.',
        ],
        [
          'Expanding',
          'You conquer villages or colonize free planet slots.',
          'A Settler carries cargo to a free slot and becomes the new station. Drones chart new sectors first.',
        ],
        [
          'Idle play',
          'Production runs until the storage is full.',
          'Same limit, but the haul is flown in. Research can even send miners on to the next rock.',
        ],
      ],
    },
    sections: [
      {
        title: 'When the classics suit you better',
        text: [
          'OGame and Tribal Wars have been around since the early 2000s. They have large communities, many languages and years of guides. If you want full worlds from day one, play them.',
          "Orion's Frontier is new and still in its test phase. The world is small, values may change, and the interface is in English only. In return, you can shape a young map before the big alliances have divided it.",
        ],
      },
      {
        title: 'Is this the Orion from OGame?',
        text: [
          "No. OGame has an expansion called Project Orion, and other games carry Orion in their name too. Orion's Frontier is an independent game by a single developer. The name comes from Orion's Belt, the three stars in our logo, where the game takes place.",
        ],
      },
    ],
    note: 'OGame and Tribal Wars are names of their respective owners. We are not connected with them.',
  },
  de: {
    title: 'Die Stämme im All? Fast.',
    lead: "Orion's Frontier ist aus der Liebe zu den Browsergame-Klassikern entstanden. Der lange Krieg unter Nachbarn kommt von Die Stämme, Flotten und Trümmerfelder kennst du aus OGame. Die Wirtschaft funktioniert anders als bei beiden.",
    same: {
      title: 'Was dir bekannt vorkommt',
      items: [
        'Eine gemeinsame Welt, die weiterläuft, während du weg bist.',
        'Ausbauten und Schiffe brauchen echte Zeit. Planen schlägt Klicken.',
        'Nachbarn überfallen, vorher aufklären und die eigene Flotte lieber nicht ungeschützt zu Hause lassen.',
        'Allianzen, die auf Dauer entscheiden, wer überlebt.',
        'Alles läuft im Browser, du musst nichts installieren.',
      ],
    },
    table: {
      title: 'Was anders läuft',
      topic: 'Thema',
      classic: 'Die Klassiker',
      rows: [
        [
          'Einkommen',
          'Gebäude auf dem Planeten oder im Dorf produzieren von allein.',
          'Du schickst Miner zu Asteroiden mit begrenztem Vorrat. Ist einer leer, brauchst du den nächsten, und deine Nachbarn auch.',
        ],
        [
          'Karte',
          'OGame listet Sonnensysteme nach Koordinaten. Die Stämme zeigt Dörfer auf einem Raster.',
          'Eine Live-Karte. Jeder Miner, jede Flotte und jeder Frachter in Sichtweite fliegt darüber, hinter deinem Scanner liegt Nebel.',
        ],
        [
          'Verlust einer Basis',
          'Bei Die Stämme senkt das Adelsgeschlecht die Zustimmung, bis das Dorf den Besitzer wechselt.',
          'Bomber schießen Stufen von den Gebäuden ab. Ist über die Hälfte weg, zerstört ein starker Treffer auf den Core die Station. Niemand übernimmt sie, die Trümmer darf jeder bergen.',
        ],
        [
          'Ausbreiten',
          'Du eroberst Dörfer oder besiedelst freie Planetenplätze.',
          'Ein Settler bringt Fracht zu einem freien Platz und wird zur neuen Station. Vorher erkunden Drohnen neue Sektoren.',
        ],
        [
          'Offline',
          'Die Produktion läuft, bis der Speicher voll ist.',
          'Die gleiche Grenze, aber die Beute wird eingeflogen. Mit Forschung fliegen Miner sogar selbst zum nächsten Asteroiden.',
        ],
      ],
    },
    sections: [
      {
        title: 'Wann die Klassiker besser zu dir passen',
        text: [
          'OGame und Die Stämme gibt es seit den frühen 2000ern. Sie haben große Communitys, viele Sprachen und jede Menge Anleitungen. Wenn du von Anfang an volle Welten willst, spiel sie.',
          "Orion's Frontier ist neu und noch in der Testphase. Die Welt ist klein, Werte können sich ändern, und die Oberfläche gibt es nur auf Englisch. Dafür kannst du eine junge Karte prägen, bevor große Allianzen sie aufgeteilt haben.",
        ],
      },
      {
        title: 'Hat das mit Orion in OGame zu tun?',
        text: [
          "Nein. OGame hat eine Erweiterung namens Project Orion, und auch andere Spiele tragen Orion im Namen. Orion's Frontier ist ein unabhängiges Spiel von einem einzelnen Entwickler. Der Name kommt vom Oriongürtel, den drei Sternen in unserem Logo. Dort spielt das Spiel.",
        ],
      },
    ],
    note: 'OGame und Die Stämme sind Namen ihrer jeweiligen Inhaber. Wir haben nichts mit ihnen zu tun.',
  },
};
