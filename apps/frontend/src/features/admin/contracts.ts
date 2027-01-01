import {
  entriesOf,
  type AdminContractOffer,
  type AdminContractTarget,
} from '@orions-frontier/shared';
import { resourceName } from '../../shared/lib/resources.js';
import { formatCount, formatPercent, typeLabel } from './format.js';
import { shipName, upgradeName } from './names.js';

/** What a contract asks for, with a second line that explains it. */
export function describeTarget(target: AdminContractTarget): {
  kind: string;
  text: string;
  note: string;
} {
  const kind = typeLabel(target.kind);
  switch (target.kind) {
    case 'mining':
      return {
        kind,
        text: `Mine ${formatCount(target.amount)} ${resourceName(target.resourceKey)}`,
        note: `At the current pace: ${formatCount(target.atCurrentPace)}`,
      };
    case 'shipyard':
      return { kind, text: `Build ${target.amount} × ${shipName(target.spacecraftKey)}`, note: '' };
    case 'building':
    case 'defense': {
      const from = target.upgrades.map(
        ({ key, fromLevel }) => `${upgradeName(target.kind, key)} from ${fromLevel}`
      );
      return from.length === 1
        ? { kind, text: `${from.join()} to ${target.toLevel}`, note: target.station }
        : {
            kind,
            text: `${from.length} ${target.kind}s to level ${target.toLevel}`,
            note: `${target.station}: ${from.join(', ')}`,
          };
    }
    case 'research':
      return {
        kind,
        text: `${upgradeName(target.kind, target.key)} from ${target.fromLevel} to ${target.toLevel}`,
        note: '',
      };
  }
}

export function describeReward({ resources, spacecraft, goal }: AdminContractOffer['reward']) {
  const parts = entriesOf(resources).map(
    ([key, amount]) => `${formatCount(amount)} ${resourceName(key)}`
  );
  if (spacecraft) parts.unshift(`${spacecraft.amount} × ${shipName(spacecraft.key)}`);
  return {
    text: parts.join(', '),
    note: goal
      ? `${formatPercent(goal.covered)} of what ${upgradeName(goal.kind, goal.key)} ${goal.level} still needs`
      : '',
  };
}
