import { canAllianceAction } from '@orions-frontier/game-config';
import type {
  AllianceRelation,
  AllianceRelationKind,
  AllianceRequest,
  MyAlliance,
  VisibleStation,
} from '@orions-frontier/shared';

export const RELATION_LABEL: Record<AllianceRelationKind, string> = {
  ally: 'Alliance pact',
  nap: 'Non-aggression pact',
  war: 'War',
};

export type StationDiplomacyOption =
  | { kind: 'invite'; allianceId: string; request: AllianceRequest | null }
  | { kind: 'apply'; tag: string; request: AllianceRequest | null }
  | { kind: 'relation'; relation: AllianceRelation }
  /** Without `pacts` only war is left: bots make none. */
  | { kind: 'propose'; allianceId: string; tag: string; pacts: boolean };

/** What the player can do with the owner of a foreign station; null when there is nothing. */
export function stationDiplomacy(
  station: Pick<VisibleStation, 'isOwn' | 'ownerType' | 'ownerId' | 'allianceTag'>,
  mine: MyAlliance | null,
  relations: readonly AllianceRelation[]
): StationDiplomacyOption | null {
  if (!mine || station.isOwn) return null;
  const { alliance, role, requests } = mine;
  const tag = station.allianceTag;
  const bot = station.ownerType === 'bot';
  // Bots form alliances only among themselves.
  if (bot && (tag === null || !alliance)) return null;

  if (tag === null) {
    if (!alliance || !role || !canAllianceAction(role, 'manage_requests')) return null;
    const request = requests.find(
      (r) => r.allianceId === alliance.id && r.userId === station.ownerId
    );
    return { kind: 'invite', allianceId: alliance.id, request: request ?? null };
  }
  if (!alliance) {
    return { kind: 'apply', tag, request: requests.find((r) => r.allianceTag === tag) ?? null };
  }
  if (tag === alliance.tag) return null;

  const relation = relations.find((r) => r.tag === tag);
  if (relation) return { kind: 'relation', relation };
  return role && canAllianceAction(role, 'diplomacy')
    ? { kind: 'propose', allianceId: alliance.id, tag, pacts: !bot }
    : null;
}
