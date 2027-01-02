import {
  ATTACK_PROTECTION_DURATION_MS,
  COMBAT,
  CORE_PROTECTION_INTEGRITY,
  durationFactor,
  INFLUENCE_FLEET_SHARE,
  INFLUENCE_RESOURCES_PER_POINT,
  LAB_SLOT_LEVEL,
  LAB_SPEED_CAP,
  LAB_SPEED_PER_LEVEL,
  SIEGE,
  TRAVEL_SPEED_FACTOR,
  WARP,
} from '@orions-frontier/game-config';
import type {
  BuildingEffectType,
  BuildingKey,
  DefenseUpgradeKey,
  ResearchKey,
  ResearchLane,
} from '@orions-frontier/shared';
import type { SiteLang } from '../../shared/lib/site-pages.js';

const percent = (share: number) => Math.round(share * 100);
const maxTimeSaving = percent(1 - durationFactor(100));
const protectionHours = ATTACK_PROTECTION_DURATION_MS / 3_600_000;
const healing = percent(SIEGE.HEAL_SHARE_PER_HOUR);
const repair = percent(SIEGE.REPAIR_FACTOR);
const pointDefense = percent(SIEGE.POINT_DEFENSE_SHARE);

interface DataCopy {
  title: string;
  lead: string;
  contents: string;
  use: { text: string; license: string; licenseUrl: string; api: string; json: string };
  buildings: { title: string; text: string };
  defense: { title: string; text: string };
  research: { title: string; text: string };
  formulas: { title: string; text: string; list: readonly (readonly [string, string])[] };
  columns: { level: string; time: string; unlocks: string; requires: string };
  /** One level, several levels. */
  levels: readonly [string, string];
  tier: string;
  lanes: Record<ResearchLane, string>;
  effects: Record<BuildingEffectType, string>;
  defenseScore: string;
}

/** Every number comes from the game's own constants, so the page follows the balancing. */
export const dataCopy: Record<SiteLang, DataCopy> = {
  en: {
    title: 'Game data: every level, cost and formula',
    lead: 'Costs, times, effects and requirements of all buildings, defenses and research. The numbers come straight from the game, so this page changes whenever the balancing does.',
    contents: 'On this page',
    use: {
      text: 'You may use this data in wikis, guides and your own tools.',
      license: 'Rules for wikis and tools (section 2a)',
      licenseUrl: 'https://github.com/momoathome/orions-frontier/blob/main/LICENSE.en',
      api: 'API documentation',
      json: 'This data as JSON',
    },
    buildings: {
      title: 'Buildings',
      text: 'A new station has every building at level 1. Times are without Core and research.',
    },
    defense: {
      title: 'Station defense',
      text: 'Defense power is the total at that level, without Shield Technology. Only bombers aimed at it take levels off.',
    },
    research: {
      title: 'Research',
      text: 'Research counts for all your stations. Times are without the Laboratory bonus, and no research goes higher than your highest Laboratory.',
    },
    formulas: {
      title: 'Formulas',
      text: 'Percentages from research are added to the base value first.',
      list: [
        [
          'Flight time',
          `Hours = distance ÷ (speed × ${TRAVEL_SPEED_FACTOR}). The slowest ship sets the speed of the whole group.`,
        ],
        [
          'Warp',
          `Flies ${WARP.SPEED} times as fast. Hydrogenium = distance × crew × ${WARP.HYDROGENIUM_PER_CREW_PER_1000} ÷ 1,000 for each leg, rounded up. Round trips pay both legs at departure.`,
        ],
        ['Mining trip', 'Hours = 2 × flight time + cargo ÷ mining rate.'],
        [
          'Upgrade and ship build time',
          `The percentages of the building (Core or Shipyard) and the research are added up. They take off at most ${maxTimeSaving}%.`,
        ],
        [
          'Research time',
          `Your highest Laboratory takes off ${LAB_SPEED_PER_LEVEL}% per level above 1, every other one ${LAB_SPEED_PER_LEVEL / 2}%, together at most ${LAB_SPEED_CAP}%. Every other Laboratory from level ${LAB_SLOT_LEVEL} adds a research slot.`,
        ],
        [
          'Combat',
          `The attack of the fleet meets the station defense plus the defense of the docked ships. The stronger side wins and the weaker one loses every ship in the fight. The winner loses (weaker ÷ stronger)^${COMBAT.LOSS_EXPONENT} of each ship type, rounded down.`,
        ],
        [
          'Loot',
          `A won attack takes ${percent(COMBAT.LOOT_SHARE)}% of each resource above the protected stock. If cargo space is short, it is split in proportion.`,
        ],
        [
          'Debris',
          `Lost ships leave ${percent(COMBAT.SHIP_DEBRIS_SHARE)}% of their cost, a destroyed station ${percent(COMBAT.STATION_DEBRIS_SHARE)}% of what its buildings and defenses cost.`,
        ],
        [
          'Integrity',
          `The share of building levels above 1 that still stand, out of those at the highest level each building ever had. All seven buildings count, the station defense does not. Only lost levels lower it and only repairs bring it back.`,
        ],
        [
          'Bomber damage',
          `Each surviving bomber deals ${SIEGE.BOMBER_DAMAGE} damage to the building or station defense it aims at. A level withstands ${SIEGE.TOUGHNESS_BASE} × ${SIEGE.TOUGHNESS_GROWTH}^(level − 1). Damage takes levels off the top, buildings stop at level 1. Of the defense the highest upgrade falls first. What is left over adds to the next hit and heals by ${healing}% of the toughness per hour. With Point Defense a station with any defense upgrade first shoots down ${pointDefense}% of the surviving bombers, rounded up.`,
        ],
        [
          'Destroying a station',
          `Only a hit on the Core does it, and only if the integrity was below ${CORE_PROTECTION_INTEGRITY}% before the hit or no building ever was above level 1. Its damage must take every level of the Core, level 1 included.`,
        ],
        [
          'Repair',
          `Levels a station had before cost ${repair}% of the resources and take the full time.`,
        ],
        [
          'Protection',
          `New players cannot be attacked for ${protectionHours} hours. Attacking someone yourself ends it early.`,
        ],
        [
          'Influence',
          `One point for every ${INFLUENCE_RESOURCES_PER_POINT} resources spent on buildings, defense and research. Ships count ${percent(INFLUENCE_FLEET_SHARE)}% of their cost.`,
        ],
      ],
    },
    columns: { level: 'Level', time: 'Time', unlocks: 'Unlocks', requires: 'Also requires' },
    levels: ['level', 'levels'],
    tier: 'Tier',
    lanes: {
      extraction: 'Extraction',
      sensors: 'Navigation & Sensors',
      engineering: 'Engineering',
      military: 'Military',
    },
    effects: {
      construction_speed: 'Upgrade time',
      spacecraft_production_bonus: 'Ship build time',
      storage_capacity: 'Storage per resource',
      protected_storage: 'Protected per resource',
      scanner_range: 'Scan range',
      dock_capacity: 'Crew slots',
      hangar_capacity: 'Crew slots',
      research_speed: 'Research time',
    },
    defenseScore: 'Defense power',
  },
  de: {
    title: 'Spieldaten: alle Stufen, Kosten und Formeln',
    lead: 'Kosten, Zeiten, Wirkung und Voraussetzungen aller Gebäude, Verteidigungen und Forschungen. Die Zahlen kommen direkt aus dem Spiel, also ändert sich diese Seite mit jedem Balancing.',
    contents: 'Auf dieser Seite',
    use: {
      text: 'Du darfst diese Daten in Wikis, Anleitungen und eigenen Tools verwenden.',
      license: 'Regeln für Wikis und Tools (Abschnitt 2a)',
      licenseUrl: 'https://github.com/momoathome/orions-frontier/blob/main/LICENSE',
      api: 'API-Dokumentation (englisch)',
      json: 'Diese Daten als JSON',
    },
    buildings: {
      title: 'Gebäude',
      text: 'In einer neuen Station steht jedes Gebäude auf Stufe 1. Die Zeiten gelten ohne Core und Forschung.',
    },
    defense: {
      title: 'Verteidigung der Station',
      text: 'Die Verteidigungskraft ist der Gesamtwert auf dieser Stufe, ohne Shield Technology. Nur Bomber, die auf sie zielen, schießen Stufen ab.',
    },
    research: {
      title: 'Forschung',
      text: 'Forschung gilt für alle deine Stationen. Die Zeiten sind ohne den Bonus der Laboratorys angegeben. Keine Forschung kommt höher als dein höchstes Laboratory.',
    },
    formulas: {
      title: 'Formeln',
      text: 'Prozente aus der Forschung kommen zuerst auf den Grundwert.',
      list: [
        [
          'Flugzeit',
          `Stunden = Entfernung ÷ (Tempo × ${TRAVEL_SPEED_FACTOR}). Das langsamste Schiff bestimmt das Tempo der ganzen Gruppe.`,
        ],
        [
          'Warp',
          `Fliegt ${WARP.SPEED}-mal so schnell. Hydrogenium = Entfernung × Crew × ${WARP.HYDROGENIUM_PER_CREW_PER_1000} ÷ 1.000 je Strecke, aufgerundet. Hin- und Rückweg werden beim Start zusammen bezahlt.`,
        ],
        ['Abbaurunde', 'Stunden = 2 × Flugzeit + Fracht ÷ Abbau pro Stunde.'],
        [
          'Bauzeit von Ausbauten und Schiffen',
          `Die Prozente des Gebäudes (Core oder Shipyard) und der Forschung werden addiert. Sie sparen höchstens ${maxTimeSaving} %.`,
        ],
        [
          'Forschungszeit',
          `Dein höchstes Laboratory spart ${LAB_SPEED_PER_LEVEL} % je Stufe über 1, jedes weitere ${LAB_SPEED_PER_LEVEL / 2} %, zusammen höchstens ${LAB_SPEED_CAP} %. Jedes weitere Laboratory ab Stufe ${LAB_SLOT_LEVEL} bringt einen Forschungsplatz.`,
        ],
        [
          'Kampf',
          `Der Angriff der Flotte trifft auf die Verteidigung der Station und der angedockten Schiffe. Die stärkere Seite gewinnt, die schwächere verliert alle Schiffe im Kampf. Der Sieger verliert von jedem Schiffstyp den Anteil (schwächer ÷ stärker)^${COMBAT.LOSS_EXPONENT.toLocaleString('de-DE')}, abgerundet.`,
        ],
        [
          'Beute',
          `Ein gewonnener Angriff nimmt ${percent(COMBAT.LOOT_SHARE)} % jeder Ressource über dem geschützten Bestand mit. Reicht der Laderaum nicht, wird er anteilig aufgeteilt.`,
        ],
        [
          'Trümmer',
          `Verlorene Schiffe hinterlassen ${percent(COMBAT.SHIP_DEBRIS_SHARE)} % ihrer Kosten, eine zerstörte Station ${percent(COMBAT.STATION_DEBRIS_SHARE)} % der Kosten ihrer Gebäude und Verteidigungen.`,
        ],
        [
          'Integrität',
          `Der Anteil der Gebäudestufen über 1, die noch stehen, gemessen an der höchsten Stufe, die jedes Gebäude je hatte. Alle sieben Gebäude zählen, die Verteidigung nicht. Nur verlorene Stufen senken sie, nur Reparaturen heben sie wieder.`,
        ],
        [
          'Bomberschaden',
          `Jeder überlebende Bomber richtet ${SIEGE.BOMBER_DAMAGE} Schaden an dem Gebäude oder der Verteidigung an, auf die er zielt. Eine Stufe hält ${SIEGE.TOUGHNESS_BASE} × ${SIEGE.TOUGHNESS_GROWTH.toLocaleString('de-DE')}^(Stufe − 1) aus. Der Schaden nimmt die Stufen von oben weg, Gebäude bleiben auf Stufe 1 stehen. Bei der Verteidigung fällt immer der höchste Ausbau zuerst. Was übrig bleibt, zählt beim nächsten Treffer mit und heilt pro Stunde um ${healing} % der Widerstandskraft. Mit Point Defense schießt eine Station mit mindestens einem Verteidigungsausbau vorher ${pointDefense} % der überlebenden Bomber ab, aufgerundet.`,
        ],
        [
          'Eine Station zerstören',
          `Das schafft nur ein Treffer auf den Core, und nur wenn die Integrität vor dem Treffer unter ${CORE_PROTECTION_INTEGRITY} % lag oder noch nie ein Gebäude über Stufe 1 war. Der Schaden muss dafür alle Stufen des Core wegnehmen, auch Stufe 1.`,
        ],
        [
          'Reparatur',
          `Stufen, die eine Station schon einmal hatte, kosten ${repair} % der Ressourcen und dauern so lange wie beim ersten Mal.`,
        ],
        [
          'Schutz',
          `Neue Spieler können ${protectionHours} Stunden lang nicht angegriffen werden. Wer selbst angreift, verliert den Schutz sofort.`,
        ],
        [
          'Influence',
          `Ein Punkt je ${INFLUENCE_RESOURCES_PER_POINT} Ressourcen, die in Gebäuden, Verteidigung und Forschung stecken. Schiffe zählen ${percent(INFLUENCE_FLEET_SHARE)} % ihrer Kosten.`,
        ],
      ],
    },
    columns: {
      level: 'Stufe',
      time: 'Zeit',
      unlocks: 'Schaltet frei',
      requires: 'Braucht zusätzlich',
    },
    levels: ['Stufe', 'Stufen'],
    tier: 'Tier',
    lanes: {
      extraction: 'Abbau',
      sensors: 'Navigation und Sensoren',
      engineering: 'Technik',
      military: 'Militär',
    },
    effects: {
      construction_speed: 'Ausbauzeit',
      spacecraft_production_bonus: 'Bauzeit der Schiffe',
      storage_capacity: 'Lager je Ressource',
      protected_storage: 'Geschützt je Ressource',
      scanner_range: 'Scanreichweite',
      dock_capacity: 'Crewplätze',
      hangar_capacity: 'Crewplätze',
      research_speed: 'Forschungszeit',
    },
    defenseScore: 'Verteidigungskraft',
  },
};

/** German names of the research effects, by the label the game shows. */
export const germanResearchEffects: Record<string, string> = {
  'Mining rate': 'Abbau pro Stunde',
  Cargo: 'Fracht',
  Storage: 'Lager',
  Yield: 'Ertrag',
  Speed: 'Tempo',
  'Scan range': 'Scanreichweite',
  Colonies: 'Kolonien',
  'Upgrade time': 'Ausbauzeit',
  'Ship build time': 'Bauzeit der Schiffe',
  'Production slots': 'Bauplätze für Schiffe',
  'Build slots': 'Bauplätze für Ausbauten',
  'Research slots': 'Forschungsplätze',
  'Building cost': 'Gebäudekosten',
  'Ship attack': 'Angriff der Schiffe',
  'Ship defense': 'Verteidigung der Schiffe',
  'Station defense': 'Verteidigung der Station',
  'Bomber damage taken': 'Erlittener Bomberschaden',
  'Bombers shot down': 'Abgeschossene Bomber',
  'Crew slots': 'Crewplätze',
  'Bomber damage': 'Schaden der Bomber',
};

/** English descriptions come from the game; these say the same in German, without numbers. */
export const germanDataTexts: Record<BuildingKey | DefenseUpgradeKey | ResearchKey, string> = {
  core: 'Das Herz deiner Station. Jede Stufe beschleunigt den Ausbau von Gebäuden und Verteidigung.',
  shipyard: 'Baut Schiffe. Höhere Stufen schalten Schiffsklassen frei und bauen schneller.',
  warehouse: 'Vergrößert das Lager und schützt einen Teil der Ressourcen vor Plünderern.',
  scanner:
    'Vergrößert den Umkreis, in dem deine Station Asteroiden, Wracks und feindliche Schiffe erkennt.',
  dock: 'Bietet Crewplätze für Miner, Bergungsschiffe, Frachter und Settler. Kampfschiffe brauchen den Hangar.',
  hangar: 'Bietet Crewplätze für Jäger und Bomber. Zivile Schiffe brauchen das Dock.',
  laboratory:
    'Öffnet neue Forschungs-Tiers und beschleunigt die Forschung. Weitere hoch ausgebaute Laboratorys bringen zusätzliche Forschungsplätze.',
  armor_plating: 'Verstärkte Panzerplatten erhöhen die Verteidigung der Station.',
  guardian_cannon: 'Eine schwere Kanone für eine stärkere feste Verteidigung.',
  defense_drones: 'Drohnen mit kurzer Reichweite patrouillieren rund um die Station.',
  minefield: 'Annäherungsminen auf den Anflugwegen zur Station.',
  extraction_algorithms: 'Miner und Bergungsschiffe bauen schneller ab.',
  cargo_compression: 'Alle Schiffe tragen mehr: beim Abbau, bei der Bergung und bei Beute.',
  hardened_storage: 'Jedes Warehouse fasst mehr und schützt mehr vor Plünderern.',
  auto_reroute:
    'Ist ein Asteroid leer, fliegen seine Miner zum nächsten sichtbaren Asteroiden mit derselben Ressource weiter.',
  smart_mining:
    'Miner lassen Adern aus, deren Ressource in der Station voll ist, und füllen sich an den anderen. Ist alles voll, kommen sie nach Hause.',
  deep_core_drilling: 'Lieferungen bringen mehr, als der Asteroid verliert.',
  autonomous_fleet:
    'Neue Miner und Miner ohne nächstes Ziel suchen sich selbst den besten sichtbaren Asteroiden.',
  ion_propulsion: 'Alle Schiffe fliegen auf jeder Strecke schneller.',
  sensor_arrays: 'Die Scanner aller Stationen reichen weiter.',
  spectral_analysis:
    'Vorkommen von Kyber Crystal erscheinen im Scanner und lassen sich abbauen. Öffnet das nächste Forschungs-Tier.',
  long_range_survey: 'Erlaubt Expeditionen in unerforschte Sektoren.',
  signature_analysis: 'Anfliegende feindliche Flotten zeigen ihre Zusammensetzung und Herkunft.',
  linked_alliance_scanner:
    'Verbindet dich mit den Scannern deiner Allianz: Du siehst, was die anderen scannen.',
  warp_drive:
    'Schiffe können beim Start in den Warp gehen und zahlen dafür Hydrogenium. Der Flug dauert dann halb so lange.',
  colony_logistics:
    'Öffnet Kolonien und den Settler. Frachter bringen Ressourcen von einer deiner Stationen zur anderen.',
  deep_spectral_analysis:
    'Vorkommen von Astatine erscheinen im Scanner und lassen sich abbauen. Öffnet das letzte Forschungs-Tier.',
  frontier_charter: 'Jede Stufe erlaubt eine weitere Kolonie.',
  construction_robotics: 'Verkürzt den Ausbau von Gebäuden und Verteidigung, zusätzlich zum Core.',
  fabrication_lines: 'Verkürzt den Bau von Schiffen, zusätzlich zum Shipyard.',
  parallel_shipyards: 'Jede Stufe lässt den Shipyard einen Auftrag mehr gleichzeitig bauen.',
  parallel_construction: 'Jede Stufe erlaubt einen Ausbau mehr zur gleichen Zeit.',
  research_network: 'Bringt einen weiteren Forschungsplatz.',
  prefab_colonies: 'Neue Kolonien starten mit weiter ausgebauten Gebäuden.',
  nanite_assembly: 'Senkt die Kosten für den Ausbau von Gebäuden.',
  weapons: 'Erhöht den Angriff aller Schiffe.',
  armor: 'Erhöht die Verteidigung aller Schiffe.',
  shields: 'Erhöht die Verteidigung jeder Station.',
  damage_control:
    'Bomber richten an Gebäuden und Verteidigung deiner Stationen weniger Schaden an.',
  point_defense:
    'Nach einem verlorenen Kampf schießt eine Station mit mindestens einem Verteidigungsausbau einen Teil der überlebenden Bomber ab, bevor sie treffen.',
  fleet_coordination: 'Bringt in jedem Dock und jedem Hangar mehr Crewplätze.',
  capital_hulls: 'Öffnet die Großkampfschiffe: zuerst Ares und Nova, danach Horus und Reaper.',
  siege_doctrine: 'Überlebende Bomber richten mehr Schaden an Gebäuden und Verteidigung an.',
};
