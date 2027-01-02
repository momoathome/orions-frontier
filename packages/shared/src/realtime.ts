import { z } from 'zod';
import { ResourceMapSchema } from './resource.js';

/** Server→client events over the WebSocket. Server, client and API docs share these payloads. */
export const realtimeEventSchemas = {
  mining_tick_completed: z
    .record(z.string(), z.never())
    .describe('Mining moved on; load trips and stock again.'),
  transport_tick_completed: z
    .object({ settled: z.number() })
    .describe('Freighters arrived or came home.'),
  resources_updated: z
    .object({ stationId: z.string(), resources: ResourceMapSchema })
    .describe('Stock of one of your stations after a delivery or payment.'),
  building_upgrade_completed: z
    .object({ stationId: z.string(), buildingKey: z.string(), newLevel: z.number() })
    .describe('A building upgrade finished.'),
  defense_upgrade_completed: z
    .object({ stationId: z.string(), upgradeKey: z.string(), newLevel: z.number() })
    .describe('A defense upgrade finished.'),
  spacecraft_build_completed: z
    .object({
      stationId: z.string(),
      spacecraftKey: z.string(),
      amount: z.number(),
      orderId: z.string(),
    })
    .describe('A ship order finished.'),
  world_mission_completed: z
    .object({ missionId: z.string(), missionType: z.string() })
    .describe('An expedition or colony ship arrived.'),
  world_mission_recalled: z
    .object({ missionId: z.string() })
    .describe('A colony ship turned back; its slot is free again and it flies home as a trip.'),
  stations_changed: z
    .record(z.string(), z.never())
    .describe(
      'The operator renamed or moved one of your stations, or gave it something; load them again.'
    ),
  research_completed: z
    .object({ technologyKey: z.string(), newLevel: z.number() })
    .describe('A research level finished.'),
  incoming_attack: z
    .object({ combatId: z.string(), defenderStationId: z.string(), arrivesAt: z.iso.datetime() })
    .describe('An attack on one of your stations was launched; its fleet stays hidden.'),
  fleet_recalled: z
    .record(z.string(), z.never())
    .describe(
      'A fleet of yours, or one that attacks or supports one of your stations, turned home.'
    ),
  message_received: z
    .object({ messageId: z.string(), fromUserId: z.string(), fromUsername: z.string() })
    .describe('Another player wrote to you.'),
  alliance_requests_changed: z
    .record(z.string(), z.never())
    .describe('An invitation or application of yours or of your alliance came, or was settled.'),
  alliance_changed: z
    .record(z.string(), z.never())
    .describe('The operator renamed your alliance, or added or removed a player; load it again.'),
  announcements_changed: z
    .record(z.string(), z.never())
    .describe('The operator announced something, or changed it; load `/me/announcements` again.'),
  feedback_answered: z
    .record(z.string(), z.never())
    .describe('The operator answered a message of yours; load `/me/feedback` again.'),
  achievement_unlocked: z
    .record(z.string(), z.never())
    .describe('Load `/me/achievements` for what the player has not been shown.'),
};

export type RealtimeEvents = {
  [K in keyof typeof realtimeEventSchemas]: z.infer<(typeof realtimeEventSchemas)[K]>;
};
export type RealtimeEventType = keyof RealtimeEvents;
