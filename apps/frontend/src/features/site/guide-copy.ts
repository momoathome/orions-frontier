import type { SiteLang } from '../../shared/lib/site-pages.js';

export interface GuideSection {
  id: string;
  title: string;
  image?: { src: string; alt: string };
  text: string[];
  list?: [term: string, text: string][];
}
interface GuideCopy {
  title: string;
  lead: string;
  contents: string;
  steps: { title: string; text: string; items: string[] };
  sections: GuideSection[];
}

export const guideCopy: Record<SiteLang, GuideCopy> = {
  en: {
    title: 'How to play: from the first asteroid to your first siege',
    lead: "Orion's Frontier is a space strategy game you play in the browser. You give the orders, the game carries them out, whether you are watching or asleep. Here is how the parts fit together.",
    contents: 'On this page',
    steps: {
      title: 'Your first evening',
      text: 'Beginner missions walk you through these steps and pay for most of them.',
      items: [
        'Send your Mole to an asteroid. Pick a close one: distance sets the length of every round trip.',
        'Upgrade the warehouse as soon as you can pay for it. A full warehouse is lost income.',
        'Add miners and spread them over carbon, titanium and hydrogenium. You need all three.',
        'Raise the shipyard and the scanner, then see who else is in range.',
        'Put your first resources into defense before the 24 hours of beginner protection run out. Launching an attack yourself ends it at once.',
        'Before you log off, start a long upgrade and check that no miner sits on an almost empty rock.',
      ],
    },
    sections: [
      {
        id: 'mining',
        title: 'Asteroid mining',
        image: {
          src: '/assets/spacecrafts/mole.webp',
          alt: 'A Mole mining ship cutting into an asteroid',
        },
        text: [
          'There are no mines that produce forever. Every asteroid holds a fixed amount, and when it is empty, it is gone from the map. A small rock keeps one Mole busy for about a night, a large one lasts far longer.',
          'You choose the asteroid and the number of miners. From then on they repeat the trip on their own: fly out, drill, fly back, unload. You can watch each of them on the map. With a Mole and a nearby rock, a round trip takes about 15 minutes.',
          'Nothing is reserved. If a neighbor works the same asteroid, whoever arrives first loads first. Ten miners empty a rock ten times as fast, for you or for them.',
        ],
        list: [
          [
            'Carbon, titanium, hydrogenium',
            'Common, in nearly every field. Everything is built from them.',
          ],
          [
            'Kyber crystal, astatine',
            'Rare. The richest fields lie where four sectors meet, so you will not be alone there.',
          ],
          ['Massive asteroids', 'Lie far from every station and need the Titan, the large miner.'],
        ],
      },
      {
        id: 'station',
        title: 'Building your station',
        image: { src: '/assets/buildings/core.webp', alt: 'The core module of a space station' },
        text: [
          'Seven buildings make up a station. None of them is optional for long, so the real question is always which one comes next.',
        ],
        list: [
          ['Core', 'Shortens every building and defense upgrade.'],
          ['Warehouse', 'Holds more cargo and hides part of it from raiders.'],
          ['Shipyard', 'Builds ships, unlocks bigger classes and gets faster.'],
          [
            'Dock',
            'Houses the crews of miners, salvagers and freighters. No free places, no more of them.',
          ],
          ['Hangar', 'Houses the crews of your warships, apart from the Dock.'],
          [
            'Scanner',
            'Widens the circle in which you identify asteroids, wrecks and other stations.',
          ],
          ['Laboratory', 'Opens research tiers and speeds research up.'],
        ],
      },
      {
        id: 'explore',
        title: 'Scouting and new colonies',
        image: { src: '/assets/spacecrafts/voyager.webp', alt: 'A Voyager drone in deep space' },
        text: [
          'Unknown space lies under fog. Voyager drones chart new sectors, and the shared map grows with them. Out there you find untouched asteroids, drifting freighters and, rarely, the ruins of something much older.',
          'A Settler founds your next station. It carries the starting cargo and becomes the station itself. Research opens the first two colonies and up to ten later on. Freighters keep them supplied, once or on a fixed route.',
        ],
      },
      {
        id: 'war',
        title: 'Raids, sieges and lost stations',
        image: {
          src: '/assets/spacecrafts/hammer.webp',
          alt: 'A Hammer siege bomber',
        },
        text: [
          'Battles follow fixed rules without luck. The attack of the fleet meets the defense of the station and its docked ships, and the stronger side wins. The bigger your advantage, the fewer ships you lose. The winner takes up to 30% of every resource the warehouse does not protect.',
          'Stations are never captured, but bombers can take them apart. Bombers that survive a won battle shoot levels off one building or off the station defense, whichever they aim at. The integrity shows how many of the building levels still stand. Siege Doctrine research helps the attacker. Damage Control and Point Defense help the defender, who can also see every wave coming.',
          'A smaller Dock or Hangar grounds the ships that no longer fit, a smaller Warehouse spills its stock into the debris. Repairs cost half the resources but take the full build time, and grounded miners go back to work by themselves.',
          'From 50% integrity on, the Core is protected and stops at level 1 like every other building. Below that, a strong enough hit on the Core breaks the station apart into a debris field. The Core of a station that never had a building above level 1 is unprotected too. If it was your last one, you start again with a new station and keep your research.',
        ],
      },
      {
        id: 'salvage',
        title: 'Salvage',
        image: {
          src: '/assets/spacecrafts/collector.webp',
          alt: 'A Collector salvage ship at a wreck',
        },
        text: [
          'Destroyed ships and stations leave debris, and old wrecks drift between the fields. Salvagers work both like miners work rock. The loser of a battle may collect as well as the winner, or a neighbor who was only watching.',
        ],
      },
      {
        id: 'alliances',
        title: 'Alliances and diplomacy',
        image: {
          src: '/assets/spacecrafts/sentinel.webp',
          alt: 'A Sentinel escort ship',
        },
        text: [
          'Up to 20 commanders form an alliance. Members cannot attack each other, station fighters at each other’s bases and can link their scanners into one radar. Alliances sign pacts and non-aggression treaties, or declare war, which lasts at least 48 hours.',
          'Some stations are run by bots. They pay the same costs, see only what their scanner sees and get no secret bonus.',
        ],
      },
      {
        id: 'offline',
        title: 'While you are offline',
        text: [
          'The world runs on the server and never pauses. Miners haul, queues finish, fleets arrive. When you come back, the logbook tells you what happened.',
          'Your warehouse sets the limit: once it is full, further cargo goes to waste. That is how you pick your own pace. A small warehouse suits people who look in every hour, a big one lasts the night.',
        ],
      },
    ],
  },
  de: {
    title: 'Anleitung: vom ersten Asteroiden bis zur ersten Belagerung',
    lead: "Orion's Frontier ist ein Weltraum-Strategiespiel im Browser. Du gibst die Befehle, das Spiel führt sie aus, egal ob du zuschaust oder schläfst. So greift alles ineinander.",
    contents: 'Auf dieser Seite',
    steps: {
      title: 'Dein erster Abend',
      text: 'Anfängermissionen führen dich durch diese Schritte und bezahlen den größten Teil davon.',
      items: [
        'Schick deine Mole zu einem Asteroiden. Nimm einen nahen, denn die Entfernung bestimmt die Dauer jeder Runde.',
        'Bau das Lager (Warehouse) aus, sobald du es bezahlen kannst. Ist es voll, geht Fracht verloren.',
        'Bau weitere Miner und verteile sie auf Carbon, Titanium und Hydrogenium. Du brauchst alle drei.',
        'Verbessere Werft (Shipyard) und Scanner und sieh nach, wer noch in Reichweite ist.',
        'Steck Ressourcen in die Verteidigung, bevor die 24 Stunden Anfängerschutz vorbei sind. Greifst du selbst jemanden an, endet er sofort.',
        'Starte vor dem Ausloggen einen langen Ausbau und prüfe, ob ein Miner an einem fast leeren Asteroiden hängt.',
      ],
    },
    sections: [
      {
        id: 'abbau',
        title: 'Asteroiden abbauen',
        image: {
          src: '/assets/spacecrafts/mole.webp',
          alt: 'Eine Mole schneidet mit Lasern in einen Asteroiden',
        },
        text: [
          'Minen, die ewig produzieren, gibt es hier nicht. Jeder Asteroid hat einen festen Vorrat. Ist er leer, verschwindet er von der Karte. Ein kleiner beschäftigt eine Mole ungefähr eine Nacht, ein großer sehr viel länger.',
          'Du wählst den Asteroiden und die Zahl der Miner. Ab dann läuft die Runde von allein: hinfliegen, abbauen, zurückfliegen, ausladen. Auf der Karte siehst du jeden einzelnen. Mit einer Mole und einem nahen Asteroiden dauert eine Runde etwa 15 Minuten.',
          'Reservieren kannst du nichts. Arbeitet ein Nachbar am selben Asteroiden, lädt zuerst, wer zuerst ankommt. Zehn Miner leeren ihn zehnmal so schnell, deine genauso wie seine.',
        ],
        list: [
          [
            'Carbon, Titanium, Hydrogenium',
            'Häufig, in fast jedem Feld. Daraus wird alles gebaut.',
          ],
          [
            'Kyber-Kristall, Astatine',
            'Selten. Die reichsten Felder liegen dort, wo vier Sektoren aufeinandertreffen. Allein bist du da nicht.',
          ],
          [
            'Massive Asteroiden',
            'Liegen weit weg von allen Stationen. Nur der große Miner Titan schafft sie.',
          ],
        ],
      },
      {
        id: 'station',
        title: 'Die Station ausbauen',
        image: { src: '/assets/buildings/core.webp', alt: 'Das Kernmodul einer Raumstation' },
        text: [
          'Eine Station hat sieben Gebäude. Auf Dauer brauchst du alle, die Frage ist nur, welches als Nächstes drankommt. Das Spiel ist auf Englisch, deshalb stehen hier die englischen Namen.',
        ],
        list: [
          ['Core', 'Der Kern verkürzt jeden Ausbau von Gebäuden und Verteidigung.'],
          ['Warehouse', 'Das Lager fasst mehr Fracht und schützt einen Teil vor Plünderern.'],
          ['Shipyard', 'Die Werft baut Schiffe, schaltet größere Klassen frei und wird schneller.'],
          [
            'Dock',
            'Bietet Platz für die Crews von Minern, Bergungsschiffen und Frachtern. Ist es voll, gibt es keine neuen.',
          ],
          ['Hangar', 'Bietet Platz für die Crews deiner Kampfschiffe, getrennt vom Dock.'],
          [
            'Scanner',
            'Vergrößert den Kreis, in dem du Asteroiden, Wracks und andere Stationen erkennst.',
          ],
          ['Laboratory', 'Das Labor öffnet neue Forschungsstufen und beschleunigt die Forschung.'],
        ],
      },
      {
        id: 'erkunden',
        title: 'Erkunden und Kolonien gründen',
        image: {
          src: '/assets/spacecrafts/voyager.webp',
          alt: 'Eine Voyager-Drohne im tiefen Weltraum',
        },
        text: [
          'Unbekannter Raum liegt im Nebel. Voyager-Drohnen erkunden neue Sektoren, und die gemeinsame Karte wächst mit. Dort draußen liegen unberührte Asteroiden, treibende Frachter und ganz selten die Ruinen von etwas viel Älterem.',
          'Mit einem Settler gründest du die nächste Station. Er bringt die Startladung mit und wird selbst zur Station. Durch Forschung sind erst zwei Kolonien möglich, später bis zu zehn. Frachter versorgen sie, einmalig oder auf fester Route.',
        ],
      },
      {
        id: 'krieg',
        title: 'Überfälle, Belagerungen und verlorene Stationen',
        image: {
          src: '/assets/spacecrafts/hammer.webp',
          alt: 'Ein Belagerungsbomber vom Typ Hammer',
        },
        text: [
          'Kämpfe laufen nach festen Regeln, ohne Glück. Der Angriff der Flotte trifft auf die Verteidigung der Station und ihrer angedockten Schiffe, die stärkere Seite gewinnt. Je größer deine Übermacht, desto weniger Schiffe verlierst du. Der Sieger nimmt bis zu 30 % von allem mit, was das Lager nicht schützt.',
          'Stationen werden nie erobert, aber Bomber können sie zerlegen. Bomber, die einen gewonnenen Kampf überleben, schießen Stufen von einem Gebäude oder von der Verteidigung ab, je nachdem, worauf sie zielen. Die Integrität zeigt, wie viele der Gebäudestufen noch stehen. Die Forschung Siege Doctrine hilft dem Angreifer. Damage Control und Point Defense helfen dem Verteidiger, der außerdem jede Welle kommen sieht.',
          'Ein kleineres Dock oder ein kleinerer Hangar hält Schiffe am Boden, die nicht mehr hineinpassen. Aus einem kleineren Warehouse fällt der Überschuss ins Trümmerfeld. Reparaturen kosten die Hälfte der Ressourcen, dauern aber so lange wie der erste Ausbau. Miner ohne Platz fliegen danach von selbst weiter.',
          'Ab 50 % Integrität ist der Core geschützt und bleibt wie jedes andere Gebäude auf Stufe 1 stehen. Darunter zerbricht die Station zu einem Trümmerfeld, wenn ein Treffer auf den Core stark genug ist. Auch eine Station, die nie ein Gebäude über Stufe 1 hatte, hat keinen geschützten Core. War es deine letzte, fängst du mit einer neuen Station an und behältst deine Forschung.',
        ],
      },
      {
        id: 'bergung',
        title: 'Wracks und Trümmer bergen',
        image: {
          src: '/assets/spacecrafts/collector.webp',
          alt: 'Ein Bergungsschiff vom Typ Collector an einem Wrack',
        },
        text: [
          'Zerstörte Schiffe und Stationen hinterlassen Trümmer, zwischen den Feldern treiben alte Wracks. Bergungsschiffe bauen beides ab wie Miner einen Asteroiden. Zugreifen darf der Sieger, der Verlierer oder ein Nachbar, der nur zugeschaut hat.',
        ],
      },
      {
        id: 'allianzen',
        title: 'Allianzen und Diplomatie',
        image: {
          src: '/assets/spacecrafts/sentinel.webp',
          alt: 'Ein Geleitschiff vom Typ Sentinel',
        },
        text: [
          'Bis zu 20 Spieler bilden eine Allianz. Mitglieder können sich nicht gegenseitig angreifen, stationieren Jäger beieinander und können ihre Scanner zu einem gemeinsamen Radar verbinden. Allianzen schließen Bündnisse und Nichtangriffspakte oder erklären Krieg, und der dauert mindestens 48 Stunden.',
          'Manche Stationen gehören Bots. Sie zahlen dieselben Kosten, sehen nur, was ihr Scanner sieht, und bekommen keinen heimlichen Bonus.',
        ],
      },
      {
        id: 'offline',
        title: 'Während du offline bist',
        text: [
          'Die Welt läuft auf dem Server und macht nie Pause. Miner liefern, Bauaufträge werden fertig, Flotten kommen an. Was passiert ist, steht danach im Logbuch.',
          'Die Grenze setzt dein Lager: Ist es voll, geht weitere Fracht verloren. So bestimmst du dein Tempo selbst. Ein kleines Lager reicht, wenn du jede Stunde reinschaust, ein großes hält die ganze Nacht.',
        ],
      },
    ],
  },
};
