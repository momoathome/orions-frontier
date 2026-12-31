import { computed, reactive } from 'vue';
import type {
  AllianceProfile,
  AllianceRelation,
  AllianceRelationKind,
  AllianceSummary,
  MyAlliance,
} from '@orions-frontier/shared';
import { apiClient } from '../../shared/api/api-client.js';
import { guarded } from '../../shared/lib/live.js';

const state = reactive<{
  mine: MyAlliance | null;
  list: AllianceSummary[];
  /** Diplomacy of the own alliance; colors other alliances' stations on the map. */
  relations: AllianceRelation[];
}>({
  mine: null,
  list: [],
  relations: [],
});

const refreshAlliance = () =>
  guarded(async () => {
    state.mine = await apiClient.get<MyAlliance>('/me/alliance');
    const id = state.mine.alliance?.id;
    state.relations = id
      ? await apiClient.get<AllianceRelation[]>(`/alliances/${id}/relations`)
      : [];
  });

/** Requests waiting for this player's answer: invitations, or applications to their alliance. */
const pendingRequests = computed(() => {
  const kind = state.mine?.alliance ? 'application' : 'invitation';
  return state.mine?.requests.filter((request) => request.kind === kind).length ?? 0;
});

/** The active relation of the own alliance with the alliance carrying this tag. */
const relationTo = (tag: string | null): AllianceRelationKind | null =>
  state.relations.find((r) => r.tag === tag && r.status === 'active')?.kind ?? null;

const refreshList = () =>
  guarded(async () => {
    state.list = await apiClient.get<AllianceSummary[]>('/alliances');
  });

/** Every action answers with the new state; errors reach the caller to show. */
const act = async (call: () => Promise<MyAlliance>) => {
  state.mine = await call();
};

const setProfile = (profile: AllianceProfile) => {
  if (state.mine) state.mine.alliance = profile;
};

const allianceStore = reactive({
  state,
  pendingRequests,
  refreshAlliance,
  refreshList,
  act,
  setProfile,
  relationTo,
});

export const useAllianceStore = () => allianceStore;
