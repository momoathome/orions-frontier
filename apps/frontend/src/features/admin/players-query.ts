import { shallowRef } from 'vue';
import { z } from 'zod';
import type { LocationQuery, LocationQueryRaw, RouteLocationRaw } from 'vue-router';
import {
  adminPeriods,
  AdminPlayerFiltersSchema,
  AdminPlayerSortSchema,
  FeedbackStateSchema,
  LogbookEntryTypeSchema,
  type AdminPeriod,
  type AdminPlayerFilters,
  type AdminPlayerSort,
  type FeedbackState,
  type LogbookEntryType,
} from '@orions-frontier/shared';

/** What the address keeps of the player list. The search text stays out: it can be an email. */
export interface PlayerListQuery {
  sort: AdminPlayerSort;
  descending: boolean;
  filters: AdminPlayerFilters;
  /** From 1. */
  page: number;
}

const numberOf = (value: LocationQuery[string] | undefined) => (value ? Number(value) : undefined);

export const pageOf = (query: LocationQuery): number => {
  const page = numberOf(query['page']) ?? 1;
  return Number.isInteger(page) && page > 0 ? page : 1;
};

/** The shortest period unless the address names another one. */
export const parsePeriod = (query: LocationQuery): AdminPeriod =>
  adminPeriods.find((period) => String(period) === query['days']) ?? adminPeriods[0];

/** Reads the address; what does not fit is left out. */
export function parsePlayerQuery(query: LocationQuery): PlayerListQuery {
  const filters = AdminPlayerFiltersSchema.safeParse({
    situation: query['situation'],
    signedUpWithin: numberOf(query['signup']),
    signupWeek: query['week'],
    activeWithin: numberOf(query['active']),
    mission: query['mission'],
  });
  // On its own, so that a trait of an old link takes no other filter with it.
  const { data: trait } = AdminPlayerFiltersSchema.shape.trait.safeParse({
    key: query['trait'],
    days: numberOf(query['within']),
  });
  return {
    sort: AdminPlayerSortSchema.safeParse(query['sort']).data ?? 'lastVisitAt',
    descending: query['order'] !== 'asc',
    filters: { ...filters.data, ...(trait ? { trait } : {}) },
    page: pageOf(query),
  };
}

export const toPlayerQuery = ({
  sort,
  descending,
  filters,
  page,
}: PlayerListQuery): LocationQueryRaw => ({
  ...filterQuery(filters),
  sort,
  order: descending ? 'desc' : 'asc',
  ...(page > 1 ? { page } : {}),
});

const filterQuery = (filters: AdminPlayerFilters): LocationQueryRaw => ({
  situation: filters.situation,
  signup: filters.signedUpWithin,
  week: filters.signupWeek,
  active: filters.activeWithin,
  mission: filters.mission,
  trait: filters.trait?.key,
  within: filters.trait?.days,
});

/** The list with only these filters. */
export const playersLink = (filters: AdminPlayerFilters): RouteLocationRaw => ({
  path: '/admin/players',
  query: filterQuery(filters),
});

export const playerPath = (id: string): string => `/admin/players/${id}`;
export const alliancePath = (id: string): string => `/admin/alliances/${id}`;

/** Which entries of a player's history the address names; no type means all of them. */
export const parseHistoryQuery = (
  query: LocationQuery
): { type: LogbookEntryType | undefined; page: number } => ({
  type: LogbookEntryTypeSchema.safeParse(query['type']).data,
  page: pageOf(query),
});

/** Which messages the address names, the open ones unless it says otherwise. */
export const parseFeedbackQuery = (
  query: LocationQuery
): { state: FeedbackState; page: number } => ({
  state: FeedbackStateSchema.safeParse(query['state']).data ?? 'open',
  page: pageOf(query),
});

/**
 * The list as it was last seen, for the way back from a player. The search text travels in the
 * state of the browser history and not in the address, because it can be an email.
 */
export const lastList = shallowRef<RouteLocationRaw>('/admin/players');

const HistoryStateSchema = z.object({ search: z.string() });
export const searchInHistory = (): string =>
  HistoryStateSchema.safeParse(window.history.state).data?.search ?? '';
