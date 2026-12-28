import type { LocationQuery, LocationQueryRaw, RouteLocationRaw } from 'vue-router';
import {
  AdminPlayerFiltersSchema,
  AdminPlayerSortSchema,
  type AdminPlayerFilters,
  type AdminPlayerSort,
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

/** Reads the address; what does not fit is left out. */
export function parsePlayerQuery(query: LocationQuery): PlayerListQuery {
  const filters = AdminPlayerFiltersSchema.safeParse({
    situation: query['situation'],
    signedUpWithin: numberOf(query['signup']),
    signupWeek: query['week'],
    activeWithin: numberOf(query['active']),
    mission: query['mission'],
  });
  const page = numberOf(query['page']) ?? 1;
  return {
    sort: AdminPlayerSortSchema.safeParse(query['sort']).data ?? 'lastVisitAt',
    descending: query['order'] !== 'asc',
    filters: filters.data ?? {},
    page: Number.isInteger(page) && page > 0 ? page : 1,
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
