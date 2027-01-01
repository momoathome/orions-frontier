import { entriesOf, type ContractReward, type ContractTarget } from '@orions-frontier/shared';
import { shipName, upgradeName } from './names.js';
import { resourceName } from './resources.js';

const formatCount = (value: number) => value.toLocaleString('en-US');

/** What a contract asks for, with a second line that explains it. `station` is the target's name. */
export function describeTarget(
  target: ContractTarget,
  station: string | null
): { kind: string; text: string; note: string } {
  switch (target.kind) {
    case 'mining':
      return {
        kind: 'Mining',
        text: `Mine ${formatCount(target.amount)} ${resourceName(target.resourceKey)}`,
        note: `At the current pace: ${formatCount(target.atCurrentPace)}`,
      };
    case 'shipyard':
      return {
        kind: 'Shipyard',
        text: `Build ${target.amount} × ${shipName(target.spacecraftKey)}`,
        note: '',
      };
    case 'building':
    case 'defense': {
      const kind = target.kind === 'building' ? 'Building' : 'Defense';
      const at = station ?? 'Lost station';
      const from = target.upgrades.map(
        ({ key, fromLevel }) => `${upgradeName(target.kind, key)} from ${fromLevel}`
      );
      return from.length === 1
        ? { kind, text: `${from.join()} to ${target.toLevel}`, note: at }
        : {
            kind,
            text: `${from.length} ${target.kind}s to level ${target.toLevel}`,
            note: `${at}: ${from.join(', ')}`,
          };
    }
    case 'research':
      return {
        kind: 'Research',
        text: `${upgradeName(target.kind, target.key)} from ${target.fromLevel} to ${target.toLevel}`,
        note: '',
      };
  }
}

export function describeReward({ resources, spacecraft, goal }: ContractReward) {
  const parts = entriesOf(resources).map(
    ([key, amount]) => `${formatCount(amount)} ${resourceName(key)}`
  );
  if (spacecraft) parts.unshift(`${spacecraft.amount} × ${shipName(spacecraft.key)}`);
  return {
    text: parts.join(', '),
    note: goal
      ? `${Math.round(goal.covered * 100)}% of what ${upgradeName(goal.kind, goal.key)} ${goal.level} still needs`
      : '',
  };
}
