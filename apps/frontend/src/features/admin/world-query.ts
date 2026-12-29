import type { LocationQuery, LocationQueryRaw, RouteLocationRaw } from 'vue-router';
import { z } from 'zod';
import {
  AdminBotGoalSchema,
  BotProfileSchema,
  FlightKindSchema,
  FlightOwnerSchema,
  type AdminBotGoal,
  type AdminFlightFilters,
  type BotProfile,
} from '@orions-frontier/shared';
import { pageOf } from './players-query.js';

/** What the address keeps of the flight list; what does not fit is left out. */
export const parseFlightQuery = (
  query: LocationQuery
): { filters: AdminFlightFilters; page: number } => ({
  filters: {
    kind: FlightKindSchema.safeParse(query['kind']).data,
    owner: FlightOwnerSchema.safeParse(query['owner']).data,
    sectorId: z.uuid().safeParse(query['sector']).data,
    failing: query['failing'] === 'true' || undefined,
  },
  page: pageOf(query),
});

const pageQuery = (page: number): LocationQueryRaw => (page > 1 ? { page } : {});

export const toFlightQuery = (filters: AdminFlightFilters, page = 1): LocationQueryRaw => ({
  kind: filters.kind,
  owner: filters.owner,
  sector: filters.sectorId,
  failing: filters.failing ? 'true' : undefined,
  ...pageQuery(page),
});

export const flightsLink = (filters: AdminFlightFilters, page?: number): RouteLocationRaw => ({
  path: '/admin/world/flights',
  query: toFlightQuery(filters, page),
});

/** The goal is that of the home station. */
export interface BotFilters {
  profile?: BotProfile | undefined;
  goal?: AdminBotGoal | undefined;
}

export const parseBotQuery = (query: LocationQuery): { filters: BotFilters; page: number } => ({
  filters: {
    profile: BotProfileSchema.safeParse(query['profile']).data,
    goal: AdminBotGoalSchema.safeParse(query['goal']).data,
  },
  page: pageOf(query),
});

export const botsLink = ({ profile, goal }: BotFilters, page = 1): RouteLocationRaw => ({
  path: '/admin/world/bots',
  query: { profile, goal, ...pageQuery(page) },
});

export const sectorPath = (id: string): string => `/admin/world/sectors/${id}`;
