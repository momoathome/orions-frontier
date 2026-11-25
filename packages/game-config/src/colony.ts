import { entriesOf, isOneOf, resourceKeys, type ResourceMap } from '@orions-frontier/shared';
import { MIN_COLONY_CARGO } from './resources.js';
import { requireSpacecraft } from './spacecrafts.js';

export const SETTLER_KEY = 'settler';

/** The loading modal starts at the least cargo a settler may carry. */
export const defaultColonyCargo = (): ResourceMap => ({ ...MIN_COLONY_CARGO });

/**
 * Why a settler cannot carry this cargo, or null if it can. With `stock`, the origin's resources
 * must cover it too. Server and modal share this rule.
 */
export function colonyCargoProblem(cargo: ResourceMap, stock?: ResourceMap): string | null {
  const entries = entriesOf(cargo);
  if (entries.some(([key, amount]) => !isOneOf(resourceKeys, key) || !Number.isInteger(amount))) {
    return 'Cargo amounts must be whole numbers of known resources';
  }
  if (entries.some(([, amount]) => amount < 0)) return 'Cargo amounts cannot be negative';
  for (const [key, least] of entriesOf(MIN_COLONY_CARGO)) {
    if ((cargo[key] ?? 0) < least) return `A colony needs at least ${least} ${key}`;
  }
  const total = entries.reduce((sum, [, amount]) => sum + amount, 0);
  const capacity = requireSpacecraft(SETTLER_KEY).cargo;
  if (total > capacity) return `The settler carries at most ${capacity} (cargo is ${total})`;
  if (stock) {
    const short = entries.find(([key, amount]) => amount > (stock[key] ?? 0));
    if (short) return `Insufficient ${short[0]}`;
  }
  return null;
}
