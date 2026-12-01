import type { ResourceDefinition, ResourceKey } from '@orions-frontier/shared';

export const resources: Record<ResourceKey, ResourceDefinition> = {
  carbon: {
    key: 'carbon',
    name: 'Carbon',
    image: '/assets/resources/carbon.png',
    rarity: 'common',
  },
  titanium: {
    key: 'titanium',
    name: 'Titanium',
    image: '/assets/resources/titanium.png',
    rarity: 'common',
  },
  hydrogenium: {
    key: 'hydrogenium',
    name: 'Hydrogenium',
    image: '/assets/resources/hydrogenium.png',
    rarity: 'common',
  },
  kyber_crystal: {
    key: 'kyber_crystal',
    name: 'Kyber Crystal',
    image: '/assets/resources/kyber_crystal.png',
    rarity: 'rare',
  },
  astatine: {
    key: 'astatine',
    name: 'Astatine',
    image: '/assets/resources/astatine.png',
    rarity: 'rare',
  },
};

/** Stock of a station founded at registration; also the least cargo a settler may carry. */
export const STARTING_RESOURCES = {
  carbon: 250,
  titanium: 300,
  hydrogenium: 275,
} as const satisfies Partial<Record<ResourceKey, number>>;

export const MIN_COLONY_CARGO = STARTING_RESOURCES;

/** Duration in milliseconds before a new account loses its attack protection. */
export const ATTACK_PROTECTION_DURATION_MS = 24 * 60 * 60 * 1_000;

/** Protection ends 24h after registration or at the renewed end after a restart. */
export const attackProtectionEndsAt = (createdAt: Date, protectedUntil: Date | null): Date =>
  new Date(
    Math.max(createdAt.getTime() + ATTACK_PROTECTION_DURATION_MS, protectedUntil?.getTime() ?? 0)
  );

/** True while the account is young or restarted and has not attacked anyone itself. */
export const isAttackProtected = (
  user: { createdAt: Date; protectedUntil: Date | null; attackProtectionBrokenAt: Date | null },
  now: Date
): boolean =>
  !user.attackProtectionBrokenAt &&
  now < attackProtectionEndsAt(user.createdAt, user.protectedUntil);
