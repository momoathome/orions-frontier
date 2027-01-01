import { parseArgs } from 'node:util';
import { entriesOf } from '@orions-frontier/shared';
import {
  drawOffers,
  incomeOf,
  targetKey,
  type ContractOffer,
  type ContractTarget,
} from '../../services/contracts/index.js';
import { GENERATED_PLAYERS } from './generated.js';
import { CONTRACT_PROFILES } from './profiles.js';

// Usage: npm run contracts:report -- [--days 2] [--profile Raider]
// Prints what the Orion Relay would offer invented players, to judge the offers by reading them.
// `--profile "Level 8"` picks every player with that in the name, also of the hundred generated ones.
const { values } = parseArgs({
  options: { days: { type: 'string' }, profile: { type: 'string' } },
});

const number = (value: number) => Math.round(value).toLocaleString('en-US');

function describeTarget(target: ContractTarget): string {
  switch (target.kind) {
    case 'mining':
      return `Mine ${number(target.amount)} ${target.resourceKey} (at your pace: ${number(target.atCurrentPace)})`;
    case 'building':
    case 'defense':
      return `${target.upgrades.map(({ key, fromLevel }) => `${key} ${fromLevel}`).join(', ')} to ${target.toLevel} (${target.stationId})`;
    case 'research':
      return `Research ${target.key} from ${target.fromLevel} to ${target.toLevel}`;
    case 'shipyard':
      return `Build ${target.amount} ${target.spacecraftKey}`;
  }
}

function describeReward({ reward }: ContractOffer): string {
  const parts = entriesOf(reward.resources).map(([key, amount]) => `${number(amount)} ${key}`);
  if (reward.spacecraft) parts.unshift(`${reward.spacecraft.amount} ${reward.spacecraft.key}`);
  const goal = reward.goal
    ? ` (${Math.round(reward.goal.covered * 100)}% of ${reward.goal.key} ${reward.goal.level})`
    : '';
  return parts.join(', ') + goal;
}

const days = Number(values.days ?? 2);
const wanted = values.profile;
const players = wanted
  ? Object.entries({ ...CONTRACT_PROFILES, ...GENERATED_PLAYERS }).filter(([name]) =>
      name.includes(wanted)
    )
  : Object.entries(CONTRACT_PROFILES);
for (const [name, player] of players) {
  console.log(`\n${name} · income ${number(incomeOf(player))}/h`);
  let yesterday = new Set<string>();
  for (let day = 1; day <= days; day += 1) {
    const offers = drawOffers(player, name, `day-${day}`, yesterday);
    yesterday = new Set(offers.map(({ target }) => targetKey(target)));
    console.table(
      offers.map((offer) => ({
        contract: describeTarget(offer.target),
        effort: `${offer.effort.toFixed(1)} h`,
        time: `${offer.hours} h`,
        value: offer.value,
        reward: describeReward(offer),
      }))
    );
  }
}
