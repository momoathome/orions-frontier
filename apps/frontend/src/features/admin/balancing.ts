import type {
  AdminPeriod,
  AdminPlayerTrait,
  BalancingFigures,
  BalancingGroup,
} from '@orions-frontier/shared';
import type { RouteLocationRaw } from 'vue-router';
import { resourceName } from '../../shared/lib/resources.js';
import { BOTS_COLOR, PLAYERS_COLOR } from './chart.js';
import { formatMedian } from './format.js';
import { playersLink } from './players-query.js';

export type Who = 'players' | 'bots';

/** The group on screen, with what its blocks need to name, color and link it. */
export interface ShownGroup {
  who: Who;
  /** "Players" or "Bots". */
  name: string;
  color: string;
  figures: BalancingGroup;
  /** The other group, for the columns beside. */
  other: { name: string; figures: BalancingGroup };
  days: AdminPeriod;
  /** Which accounts are in it, for the line of a block. */
  counted: string;
}

export function shownGroup(who: Who, days: AdminPeriod, figures: BalancingFigures): ShownGroup {
  const { players, bots } = figures;
  return who === 'players'
    ? {
        who,
        name: 'Players',
        color: PLAYERS_COLOR,
        figures: players,
        other: { name: 'Bots', figures: bots },
        days,
        counted: `Players active in the last ${days} days`,
      }
    : {
        who,
        name: 'Bots',
        color: BOTS_COLOR,
        figures: bots,
        other: { name: 'Players', figures: players },
        days,
        counted: 'All bots',
      };
}

/** The players behind a row, for the part of a row that is a link; rows of bots open nothing. */
export const rowLink = (
  { who, days }: Pick<ShownGroup, 'who' | 'days'>,
  key: AdminPlayerTrait,
  accounts: number
): { to?: RouteLocationRaw } =>
  who === 'players' && accounts > 0 ? { to: playersLink({ trait: { key, days } }) } : {};

export const middleHalf = (
  spread: { low: number; high: number } | null,
  format: (value: number) => string = formatMedian
): string => (spread ? `${format(spread.low)} – ${format(spread.high)}` : '');

/** How a trait reads where rows and filters name it; `now`: it holds today, not in the period. */
interface TraitText {
  label: string;
  meaning: string;
  now?: boolean;
}
const storage = (key: string): TraitText => ({
  label: `${resourceName(key)} storage full`,
  meaning: `At least 95% full of ${resourceName(key)} at one active station or more, as of now.`,
  now: true,
});
const signup = (label: string): TraitText => ({
  label: `Signed up ${label} days ago`,
  meaning: `Signed up ${label} UTC days ago.`,
  now: true,
});

export const TRAIT_TEXT: Record<AdminPlayerTrait, TraitText> = {
  storage_full_carbon: storage('carbon'),
  storage_full_titanium: storage('titanium'),
  storage_full_hydrogenium: storage('hydrogenium'),
  storage_full_kyber_crystal: storage('kyber_crystal'),
  storage_full_astatine: storage('astatine'),
  signup_0_1: signup('0–1'),
  signup_2_3: signup('2–3'),
  signup_4_7: signup('4–7'),
  signup_8_14: signup('8–14'),
  signup_15_30: signup('15–30'),
  signup_31_up: signup('31 or more'),
  attacked_someone: {
    label: 'Attacked someone',
    meaning: 'Their fleet fought a battle at a station of somebody else.',
  },
  attack_won: { label: 'Won an attack', meaning: 'Won a battle as the attacker.' },
  attack_losses: { label: 'Lost ships attacking', meaning: 'Lost ships in a battle they started.' },
  station_destroyed: {
    label: 'Destroyed a station',
    meaning: 'Destroyed a station of somebody else.',
  },
  was_attacked: { label: 'Was attacked', meaning: 'A battle was fought at one of their stations.' },
  attack_repelled: {
    label: 'Repelled an attack',
    meaning: 'Won a battle at one of their stations.',
  },
  defense_losses: {
    label: 'Lost ships defending',
    meaning: 'Ships were lost defending one of their stations, those of allies included.',
  },
  station_lost: { label: 'Lost a station', meaning: 'One of their stations was destroyed.' },
  came_back: {
    label: 'Came back after an attack',
    meaning: 'Active on one of the 7 days after the latest attack on them.',
  },
  not_back: {
    label: 'Did not come back after an attack',
    meaning: 'Not active on any of the 7 days after the latest attack on them.',
  },
  uses_transport: {
    label: 'Sent a transport',
    meaning: 'A transport departed from one of their stations, those of routes included.',
  },
  uses_combat: {
    label: 'Sent an attack',
    meaning: 'A fleet left to attack, even if it turned back.',
  },
  uses_alliance: { label: 'In an alliance', meaning: 'Member of an alliance now.', now: true },
  uses_colony: {
    label: 'Has a colony',
    meaning: 'More than one active station now.',
    now: true,
  },
  uses_expedition: { label: 'Sent an expedition', meaning: 'An expedition departed.' },
  uses_warp: {
    label: 'Flew at warp',
    meaning: 'A trip departed at warp. Expeditions and colony ships do not store their warp.',
  },
};

/** Traits that count accounts whether they were active or not. */
const COUNTS_INACTIVE = new Set<AdminPlayerTrait>([
  'attacked_someone',
  'attack_won',
  'attack_losses',
  'station_destroyed',
  'was_attacked',
  'attack_repelled',
  'defense_losses',
  'station_lost',
]);

/** A trait as a filter: a label that names the period, and what it means. */
export function traitFilter({ key, days }: { key: AdminPlayerTrait; days: AdminPeriod }) {
  const { label, meaning, now = false } = TRAIT_TEXT[key];
  const period = `last ${days} days`;
  if (key === 'came_back' || key === 'not_back') {
    return {
      label: `${label} · judged in the ${period}`,
      meaning: `${meaning} Those 7 days ended on one of the ${days} days before today, so battles of the last 7 days are not in it, nor any from more than 90 days ago.`,
    };
  }
  return {
    label: `${label} · ${now ? 'active in the ' : ''}${period}`,
    meaning: COUNTS_INACTIVE.has(key)
      ? `${meaning} Period: the ${period}, today included.`
      : `${meaning} Only players active in the ${period}, today included.`,
  };
}
