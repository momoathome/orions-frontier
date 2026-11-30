import { reactive } from 'vue';
import type { AllianceProfile, AllianceSummary, MyAlliance } from '@orions-frontier/shared';
import { apiClient } from '../../shared/api/api-client.js';
import { guarded } from '../../shared/lib/live.js';

const state = reactive<{ mine: MyAlliance | null; list: AllianceSummary[] }>({
  mine: null,
  list: [],
});

const refreshAlliance = () =>
  guarded(async () => {
    state.mine = await apiClient.get<MyAlliance>('/me/alliance');
  });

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

const allianceStore = reactive({ state, refreshAlliance, refreshList, act, setProfile });

export const useAllianceStore = () => allianceStore;
