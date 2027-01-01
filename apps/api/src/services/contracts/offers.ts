import { required, type ContractReward } from '@orions-frontier/shared';
import { CONTRACTS } from '@orions-frontier/game-config';
import { SeededRng } from '../../lib/world-gen/rng.js';
import { listCandidates, targetKey, type ContractCandidate } from './candidates.js';
import { incomeOf, type ContractPlayer } from './player.js';
import { buildReward, rewardValue, type RewardKind } from './rewards.js';

export interface ContractOffer extends Omit<ContractCandidate, 'weight'> {
  /** The reward in units of the basic resources. */
  value: number;
  reward: ContractReward;
}

const askedShare = ({ target }: ContractCandidate) =>
  target.kind === 'mining' ? target.targetShare : 0;

/** Whether the board may take `candidate` next to what is already on it. */
function fits(candidate: ContractCandidate, board: readonly ContractCandidate[]): boolean {
  const { LARGE, MAX_LARGE } = CONTRACTS.EFFORT;
  const together = [...board, candidate];
  return (
    board.every(({ target }) => targetKey(target) !== targetKey(candidate.target)) &&
    together.filter(({ target }) => target.kind === candidate.target.kind).length <=
      CONTRACTS.MAX_PER_KIND &&
    together.filter(({ effort }) => effort > LARGE).length <= MAX_LARGE &&
    together.reduce((sum, other) => sum + askedShare(other), 0) <= CONTRACTS.MINING.MAX_TOTAL_SHARE
  );
}

function pickWeighted(candidates: readonly ContractCandidate[], rng: SeededRng): ContractCandidate {
  let roll = rng.next() * candidates.reduce((sum, { weight }) => sum + weight, 0);
  const picked = candidates.find(({ weight }) => (roll -= weight) < 0);
  return required(picked ?? candidates.at(-1), 'contract candidate');
}

/**
 * The Relay's offers for one player and day; the same input always gives the same offers.
 * `yesterday` holds the target keys of the day before, which only come again if nothing else fits.
 */
export function drawOffers(
  player: ContractPlayer,
  userId: string,
  day: string,
  yesterday: ReadonlySet<string> = new Set()
): ContractOffer[] {
  const rng = new SeededRng(`${userId}:contracts:${day}`);
  const pool = listCandidates(player);
  const board: ContractCandidate[] = [];
  while (board.length < CONTRACTS.OFFERS_PER_DAY) {
    const fitting = pool.filter((candidate) => fits(candidate, board));
    if (fitting.length === 0) break;
    const isNew = ({ target }: ContractCandidate) => !yesterday.has(targetKey(target));
    const open = fitting.some(isNew) ? fitting.filter(isNew) : fitting;
    const used = new Set(board.map(({ target }) => target.kind));
    const kinds = [...new Set(open.map(({ target }) => target.kind))];
    const fresh = kinds.filter((kind) => !used.has(kind));
    const kind = rng.pick(used.size < CONTRACTS.MIN_KINDS && fresh.length > 0 ? fresh : kinds);
    board.push(
      pickWeighted(
        open.filter(({ target }) => target.kind === kind),
        rng
      )
    );
  }

  const income = incomeOf(player);
  const { SHARE_OF_EFFORT, KIND_FACTOR } = CONTRACTS.REWARD;
  const rewardKinds: RewardKind[] = ['supplies', 'grant', 'ships'];
  const first = rng.nextInt(0, rewardKinds.length - 1);
  return board.map(({ target, effort, hours }, index) => {
    const share = SHARE_OF_EFFORT * KIND_FACTOR[target.kind];
    const value = Math.floor((effort * income * share) / 10) * 10;
    const kind = required(rewardKinds[(first + index) % rewardKinds.length], 'reward kind');
    const reward = buildReward(player, target, value, kind, rng);
    return { target, effort, hours, value: rewardValue(reward), reward };
  });
}
