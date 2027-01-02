import type { SpacecraftRole } from '@orions-frontier/shared';

export interface ShipGroup {
  id: string;
  roles: readonly SpacecraftRole[];
  title: { en: string; de: string };
  text: { en: string; de: string };
}

export const shipGroups: readonly ShipGroup[] = [
  {
    id: 'miners',
    roles: ['miner'],
    title: { en: 'Miners', de: 'Miner' },
    text: {
      en: 'Every station lives off its miners. You assign them to an asteroid once, and they fly, drill, return and unload until the rock is empty. Only the Titan can work massive asteroids.',
      de: 'Von den Minern lebt jede Station. Du schickst sie einmal zu einem Asteroiden, dann fliegen, bohren und liefern sie, bis er leer ist. Massive Asteroiden schafft nur der Titan.',
    },
  },
  {
    id: 'salvagers',
    roles: ['salvager'],
    title: { en: 'Salvagers', de: 'Bergungsschiffe' },
    text: {
      en: 'They work wrecks and battle debris the way miners work rock. They dig more slowly, but wrecks are richer, and anyone who can scan a wreck may empty it.',
      de: 'Sie bauen Wracks und Trümmer ab wie Miner einen Asteroiden. Das dauert länger, lohnt sich aber mehr. Ein Wrack darf jeder leeren, der es im Scanner hat.',
    },
  },
  {
    id: 'warships',
    roles: ['fighter', 'bomber'],
    title: { en: 'Fighters, capital ships and bombers', de: 'Jäger, Großkampfschiffe und Bomber' },
    text: {
      en: 'A fleet flies as fast as its slowest ship. Fighters win the battle; the Hammer has to survive it, because only bombers damage the station itself.',
      de: 'Eine Flotte ist so schnell wie ihr langsamstes Schiff. Jäger gewinnen den Kampf, der Hammer muss ihn überleben: Nur Bomber beschädigen die Station selbst.',
    },
  },
  {
    id: 'support',
    roles: ['colony', 'transport'],
    title: { en: 'Settlers and freighters', de: 'Kolonieschiffe und Frachter' },
    text: {
      en: 'A Settler becomes your next station, along with the cargo you load. Freighters then move resources between your stations, once or on a fixed route.',
      de: 'Ein Settler wird mitsamt seiner Ladung zu deiner nächsten Station. Frachter verteilen danach Ressourcen zwischen deinen Stationen, einmalig oder auf fester Route.',
    },
  },
];

/** English descriptions come from the game; these say the same in German. */
export const germanShipTexts: Record<string, string> = {
  merlin: 'Schneller, wendiger Abfangjäger für kurze Überfälle.',
  comet: 'Ausgewogener Abfangjäger mit hohem Tempo und solider Feuerkraft.',
  javelin: 'Schwerer Angriffsjäger mit starker Bewaffnung und dicker Panzerung.',
  sentinel: 'Schweres Geleitschiff mit starker Verteidigung.',
  ares: 'Schweres Großkampfschiff für Angriffe an vorderster Front.',
  hammer:
    'Langsamer Belagerungsbomber. Überlebt er einen Sieg, verliert die Station Stufen und Integrität.',
  nova: 'Schlachtschiff für die Front mit extrem starker Verteidigung.',
  horus: 'Riesiger Dreadnought mit gewaltiger Feuerkraft und viel Laderaum.',
  reaper: 'Kolossales Kriegsschiff, gebaut, um ganze Flotten auszulöschen.',
  mole: 'Kompaktes Abbauschiff, ideal für dichte Asteroidenfelder.',
  titan: 'Große Abbauplattform mit riesigem Laderaum für massive Asteroiden.',
  collector: 'Kleines Bergungsschiff für Wracks und Trümmer.',
  reclaimer: 'Große Bergungsplattform für wertvolle Wracks.',
  settler: 'Langsames Kolonieschiff. Es bringt die Startladung mit und wird zur neuen Station.',
  courier: 'Flinker Frachter für Ressourcen zwischen deinen Stationen.',
  hauler: 'Langsamer Großfrachter mit riesigem Laderaum für die Versorgung der Kolonien.',
};
