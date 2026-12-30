import type { SpacecraftRole } from '@orions-frontier/shared';

/** Combat and work values a ship card compares across the fleet. */
export type ShipStat = 'attack' | 'defense' | 'speed' | 'cargo' | 'miningRate';

type RoleTheme = Record<'topBar' | 'badge' | 'badgeText' | 'statValue' | 'amount', string>;

export const roleThemes: Record<SpacecraftRole, RoleTheme> = {
  fighter: {
    topBar: 'bg-rose-500',
    badge: 'bg-rose-500/15 border-rose-500/30',
    badgeText: 'text-rose-300',
    statValue: 'text-rose-200',
    amount: 'text-rose-300',
  },
  bomber: {
    topBar: 'bg-orange-600',
    badge: 'bg-orange-600/15 border-orange-600/30',
    badgeText: 'text-orange-300',
    statValue: 'text-orange-200',
    amount: 'text-orange-300',
  },
  miner: {
    topBar: 'bg-amber-500',
    badge: 'bg-amber-500/15 border-amber-500/30',
    badgeText: 'text-amber-300',
    statValue: 'text-amber-200',
    amount: 'text-amber-300',
  },
  salvager: {
    topBar: 'bg-violet-500',
    badge: 'bg-violet-500/15 border-violet-500/30',
    badgeText: 'text-violet-300',
    statValue: 'text-violet-200',
    amount: 'text-violet-300',
  },
  colony: {
    topBar: 'bg-emerald-500',
    badge: 'bg-emerald-500/15 border-emerald-500/30',
    badgeText: 'text-emerald-300',
    statValue: 'text-emerald-200',
    amount: 'text-emerald-300',
  },
  transport: {
    topBar: 'bg-sky-500',
    badge: 'bg-sky-500/15 border-sky-500/30',
    badgeText: 'text-sky-300',
    statValue: 'text-sky-200',
    amount: 'text-sky-300',
  },
};

/** `@error` handler for images: hides an image that cannot be loaded. */
export function hideBrokenImage(event: Event): void {
  if (event.target instanceof HTMLImageElement) event.target.style.display = 'none';
}

/** Window of a FleetPlan: only as large as the number of ship types on offer needs. */
export function planWindow(types: number): { size: 'md' | 'lg' | 'xl'; steady: boolean } {
  if (types === 1) return { size: 'md', steady: false };
  return { size: types > 2 ? 'xl' : 'lg', steady: types > 6 };
}
