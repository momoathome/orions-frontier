import {
  buildings,
  calculateBuildingBuildTime,
  calculateBuildingEffect,
  calculateBuildingUpgradeCost,
  calculateDefenseUpgradeBuildTime,
  calculateDefenseUpgradeCost,
  calculateDefenseUpgradeEffect,
  calculateResearchCost,
  calculateResearchDuration,
  defenseUpgrades,
  requirementBlockers,
  researchDefinitions,
  researchRequirements,
  unlocksByBuildingLevel,
} from '@orions-frontier/game-config';
import {
  resourceKeys,
  type BuildingEffect,
  type Requirements,
  type ResearchLane,
  type ResourceKey,
} from '@orions-frontier/shared';
import { formatBlocker, formatBuildTime, formatResearchEffect } from '../../shared/lib/format.js';
import { resourceName } from '../../shared/lib/resources.js';
import type { SiteLang } from '../../shared/lib/site-pages.js';
import { dataCopy, germanDataTexts, germanResearchEffects } from './data-copy.js';

export interface DataEntry {
  key: string;
  name: string;
  description: string;
  levels: number;
  /** What the first level needs, e.g. "Laboratory 3, Sensor Arrays 1"; empty without any. */
  requires: string;
  columns: string[];
  rows: string[][];
}

interface LevelRow {
  level: number;
  costs: readonly { resourceKey: ResourceKey; amount: number }[];
  /** Null for the level a building starts with. */
  seconds: number | null;
  effects: string[];
  note: string;
}

const NONE = '–';

/** "Core 5, Weapons Technology 2": everything a requirement names, nothing reached yet. */
export const requirementText = (requirements: Requirements): string =>
  requirementBlockers(requirements, {}, {}).map(formatBlocker).join(', ');

const levelsUpTo = (max: number) => Array.from({ length: max }, (_, index) => index + 1);

/** One table: a column per resource the entry ever costs, and the note only where one exists. */
function table(
  lang: SiteLang,
  effectLabels: string[],
  noteLabel: string,
  levels: LevelRow[]
): Pick<DataEntry, 'columns' | 'rows'> {
  const { columns } = dataCopy[lang];
  const number = numberFormat(lang);
  const used = resourceKeys.filter((key) =>
    levels.some(({ costs }) => costs.some(({ resourceKey }) => resourceKey === key))
  );
  const noted = levels.some(({ note }) => note !== '');
  return {
    columns: [
      columns.level,
      ...effectLabels,
      ...used.map(resourceName),
      columns.time,
      ...(noted ? [noteLabel] : []),
    ],
    rows: levels.map(({ level, costs, seconds, effects, note }) => [
      String(level),
      ...effects,
      ...used.map((key) => {
        const cost = costs.find(({ resourceKey }) => resourceKey === key);
        return cost ? number(cost.amount) : NONE;
      }),
      seconds === null ? NONE : formatBuildTime(seconds),
      ...(noted ? [note || NONE] : []),
    ]),
  };
}

export const numberFormat = (lang: SiteLang) => (value: number) =>
  value.toLocaleString(lang === 'de' ? 'de-DE' : 'en-US');

const PERCENT_LESS: readonly BuildingEffect['type'][] = [
  'construction_speed',
  'spacecraft_production_bonus',
  'research_speed',
];

export function buildingEntries(lang: SiteLang): DataEntry[] {
  const copy = dataCopy[lang];
  const number = numberFormat(lang);
  const effectText = ({ type, value }: BuildingEffect) =>
    PERCENT_LESS.includes(type) ? (value > 0 ? `-${value}%` : '0%') : number(value);
  // The one phrase among the unlocks that is not a name from the game.
  const unlockText = (name: string) =>
    lang === 'de' ? name.replace(/^Tier (\d) research$/, 'Forschung Tier $1') : name;
  return buildings.map(({ key, name, description, maxLevel }) => {
    const unlocks = unlocksByBuildingLevel(key);
    return {
      key,
      name,
      description: lang === 'de' ? germanDataTexts[key] : description,
      levels: maxLevel,
      requires: '',
      ...table(
        lang,
        calculateBuildingEffect(key, 1).map(({ type }) => copy.effects[type]),
        copy.columns.unlocks,
        levelsUpTo(maxLevel).map((level) => ({
          level,
          costs: level > 1 ? calculateBuildingUpgradeCost(key, level) : [],
          seconds: level > 1 ? calculateBuildingBuildTime(key, level) : null,
          effects: calculateBuildingEffect(key, level).map(effectText),
          note: (unlocks[level] ?? []).map(unlockText).join(', '),
        }))
      ),
    };
  });
}

export function defenseEntries(lang: SiteLang): DataEntry[] {
  const number = numberFormat(lang);
  return defenseUpgrades.map(({ key, name, description, maxLevel, requirements }) => ({
    key,
    name,
    description: lang === 'de' ? germanDataTexts[key] : description,
    levels: maxLevel,
    requires: requirementText(requirements),
    ...table(
      lang,
      [dataCopy[lang].defenseScore],
      '',
      levelsUpTo(maxLevel).map((level) => ({
        level,
        costs: calculateDefenseUpgradeCost(key, level),
        seconds: calculateDefenseUpgradeBuildTime(key, level),
        effects: calculateDefenseUpgradeEffect(key, level).map(({ value }) => number(value)),
        note: '',
      }))
    ),
  }));
}

export function researchEntries(lang: SiteLang, lane: ResearchLane): DataEntry[] {
  const copy = dataCopy[lang];
  return researchDefinitions
    .filter((definition) => definition.lane === lane)
    .map(({ key, name, description, tier, maxLevel, effect, levelRequirements }) => ({
      key,
      name: `${name} (${copy.tier} ${tier})`,
      description: lang === 'de' ? germanDataTexts[key] : description,
      levels: maxLevel,
      requires: requirementText(researchRequirements(key, 1)),
      ...table(
        lang,
        effect
          ? [lang === 'de' ? (germanResearchEffects[effect.label] ?? effect.label) : effect.label]
          : [],
        copy.columns.requires,
        levelsUpTo(maxLevel).map((level) => ({
          level,
          costs: calculateResearchCost(key, level),
          seconds: calculateResearchDuration(key, level, []),
          effects: effect ? [formatResearchEffect(effect, level)] : [],
          note: requirementText(levelRequirements?.[level] ?? {}),
        }))
      ),
    }));
}
