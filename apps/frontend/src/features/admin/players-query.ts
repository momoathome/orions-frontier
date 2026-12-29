import { shallowRef } from 'vue';
import { z } from 'zod';
import type { LocationQuery, LocationQueryRaw, RouteLocationRaw } from 'vue-router';
import {
  AdminPlayerFiltersSchema,
  AdminPlayerSortSchema,
  LogbookEntryTypeSchema,
  type AdminPlayerFilters,
  type AdminPlayerSort,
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

const pageOf = (query: LocationQuery) => {
  const page = numberOf(query['page']) ?? 1;
  return Number.isInteger(page) && page > 0 ? page : 1;
};

/** Reads the address; what does not fit is left out. */
export function parsePlayerQuery(query: LocationQuery): PlayerListQuery {
  const filters = AdminPlayerFiltersSchema.safeParse({
    situation: query['situation'],
    signedUpWithin: numberOf(query['signup']),
    signupWeek: query['week'],
    activeWithin: numberOf(query['active']),
    mission: query['mission'],
  });
  return {
    sort: AdminPlayerSortSchema.safeParse(query['sort']).data ?? 'lastVisitAt',
    descending: query['order'] !== 'asc',
    filters: filters.data ?? {},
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
});

/** The list with only these filters. */
export const playersLink = (filters: AdminPlayerFilters): RouteLocationRaw => ({
  path: '/admin/players',
  query: filterQuery(filters),
});

export const playerPath = (id: string): string => `/admin/players/${id}`;

/** Which entries of a player's history the address names; no type means all of them. */
export const parseHistoryQuery = (
  query: LocationQuery
): { type: LogbookEntryType | undefined; page: number } => ({
  type: LogbookEntryTypeSchema.safeParse(query['type']).data,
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
