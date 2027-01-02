import { ALLIANCE, MAX_BOT_ALLIANCE_MEMBERS } from '@orions-frontier/game-config';
import { AppError, ErrorCode, type MyAlliance } from '@orions-frontier/shared';
import { getDb } from '../../lib/db/index.js';
import type { BotStrength } from '../../lib/db/schema/bot-controllers.js';
import { calcDistance } from '../../lib/travel.js';
import {
  acceptRequest,
  applyToAlliance,
  createAlliance,
  deleteAllianceRequest,
  disbandAlliance,
  getMyAlliance,
} from '../alliance/index.js';
import { stableHash } from './profiles.js';
import { listBotCompany } from './repositories/bot-controllers.js';

// Bots keep company among themselves: small alliances of neighbors, founded, applied to and joined
// through the services of the players.

/** A bot joins once its attack protection is over. */
const SETTLED_MS = 24 * 3_600_000;
/** Allies further away would arrive too late to help. */
export const COMPANY_REACH = 12_000;
/** Nobody founds an alliance for fewer bots than this. */
const MIN_COMPANY = 3;
/** A founder still alone after this gives up; by then every bot in reach has looked in. */
const ALONE_MS = 24 * 3_600_000;

const COMPANY_NAMES: readonly (readonly [tag: string, name: string])[] = [
  ['IRON', 'Iron Talons'],
  ['DRFT', 'Driftborn'],
  ['ASH', 'Ashen Wake'],
  ['QRRY', 'Quarry Kin'],
  ['LNTN', 'Lantern Watch'],
  ['HOLW', 'Hollow Stars'],
  ['COPR', 'Copper Halo'],
  ['EMBR', 'Ember Chorus'],
  ['TIDE', 'Tidebreakers'],
  ['GRVL', 'Gravel Crown'],
  ['NINE', 'The Ninth Orbit'],
  ['STAT', 'Static Choir'],
  ['BRNT', 'Burnt Compass'],
  ['FRST', 'Frostline'],
  ['RUST', 'Rustwing Pact'],
  ['VOLT', 'Volt Harbor'],
  ['CINR', 'Cinder Row'],
  ['PALE', 'Pale Meridian'],
  ['SLAG', 'Slag Saints'],
  ['ECHO', 'Echo Reach'],
  ['BLCK', 'Black Ballast'],
  ['THRN', 'Thorn Array'],
  ['GLAS', 'Glass Anvil'],
  ['DUSK', 'Dusk Runners'],
  ['MOSS', 'Moss and Steel'],
  ['OXID', 'Oxide Union'],
  ['KEEL', 'Broken Keel'],
  ['SALT', 'Salt Circuit'],
  ['PYRE', 'Pyrelight'],
  ['ORE', 'Oreborn'],
  ['LAST', 'Last Beacon'],
  ['GRIM', 'Grim Foundry'],
  ['HAZE', 'Haze Walkers'],
  ['BOLT', 'Bolt and Tether'],
  ['FERR', 'Ferrous Dawn'],
  ['WARD', 'Outer Wardens'],
  ['FLUX', 'Flux Caravan'],
  ['SHRD', 'Shardkeepers'],
  ['COIL', 'Cold Coil'],
  ['VEIN', 'Deepvein'],
];

/** A bot with a station, as the others see it. */
export interface Neighbor {
  userId: string;
  strength: BotStrength;
  joinedAt: Date;
  allianceLeftAt: Date | null;
  /** The home station. */
  x: number;
  y: number;
  allianceId: string | null;
  founder: boolean;
}

const isFree = (bot: Neighbor, now: Date) =>
  bot.allianceId === null &&
  now.getTime() - bot.joinedAt.getTime() >= SETTLED_MS &&
  now.getTime() - (bot.allianceLeftAt?.getTime() ?? -Infinity) >= ALLIANCE.JOIN_COOLDOWN_MS;

/** At most one strong bot per alliance, so that none becomes a block nobody can touch. */
const fits = (members: readonly { strength: BotStrength }[], strength: BotStrength) =>
  members.length < MAX_BOT_ALLIANCE_MEMBERS &&
  (strength !== 'strong' || members.every((member) => member.strength !== 'strong'));

/**
 * The alliance a free bot applies to, the one whose founder lives nearest, or `found` if there is
 * none in reach but enough other free bots; null if it stays alone.
 */
export function chooseCompany(
  self: Neighbor,
  bots: readonly Neighbor[],
  now: Date
): { join: string } | 'found' | null {
  if (!isFree(self, now)) return null;
  const near = bots
    .filter((bot) => bot.userId !== self.userId && calcDistance(self, bot) <= COMPANY_REACH)
    .sort(
      (a, b) => calcDistance(self, a) - calcDistance(self, b) || (a.userId < b.userId ? -1 : 1)
    );
  for (const { founder, allianceId } of near) {
    if (!founder || !allianceId) continue;
    const members = bots.filter((bot) => bot.allianceId === allianceId);
    if (fits(members, self.strength)) return { join: allianceId };
  }
  const company = [self];
  for (const bot of near) if (isFree(bot, now) && fits(company, bot.strength)) company.push(bot);
  return company.length >= MIN_COMPANY ? 'found' : null;
}

/** Founds under the first name of the list, from a place of the bot's own, that is not taken. */
async function foundAlliance(userId: string, now: Date) {
  const start = stableHash(`${userId}:alliance`);
  for (let index = 0; index < COMPANY_NAMES.length; index += 1) {
    const entry = COMPANY_NAMES[(start + index) % COMPANY_NAMES.length];
    if (!entry) return;
    const [tag, name] = entry;
    try {
      await createAlliance(userId, { tag, name }, now);
      return;
    } catch (error) {
      if (!(error instanceof AppError) || error.code !== ErrorCode.ALREADY_EXISTS) throw error;
    }
  }
}

/** The founder takes in whoever fits, in the order they applied, and turns the others down. */
async function answerApplications(
  userId: string,
  allianceId: string,
  requests: MyAlliance['requests'],
  bots: readonly Neighbor[],
  now: Date
) {
  const members = bots.filter((bot) => bot.allianceId === allianceId);
  for (const request of requests) {
    const applicant = bots.find((bot) => bot.userId === request.userId);
    if (applicant && isFree(applicant, now) && fits(members, applicant.strength)) {
      await acceptRequest(userId, request.id, now);
      members.push(applicant);
    } else {
      await deleteAllianceRequest(userId, request.id, now);
    }
  }
}

/**
 * What a bot does about its alliance when it looks in: answer applications as the founder, else
 * apply somewhere or found one. A founder nobody joined starts over.
 * known-limit: an alliance that shrinks to two members goes on; merge them if that gets common.
 */
export async function keepCompany(userId: string, now: Date): Promise<void> {
  const mine = await getMyAlliance(userId, now);
  const { alliance } = mine;
  if (alliance) {
    const applications = mine.requests.filter((request) => request.allianceId === alliance.id);
    if (applications.length > 0) {
      const bots = await listBotCompany(getDb());
      await answerApplications(userId, alliance.id, applications, bots, now);
      return;
    }
    const age = now.getTime() - new Date(alliance.createdAt).getTime();
    if (alliance.members.length > 1 || age < ALONE_MS) return;
    await disbandAlliance(userId, alliance.id, now);
  }
  // One application at a time; an unanswered one expires after a week.
  if (mine.requests.length > 0) return;
  const bots = await listBotCompany(getDb());
  const self = bots.find((bot) => bot.userId === userId);
  const choice = self ? chooseCompany(self, bots, now) : null;
  if (choice === 'found') await foundAlliance(userId, now);
  else if (choice) await applyToAlliance(userId, choice.join, '', now);
}
