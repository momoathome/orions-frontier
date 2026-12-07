import { reactive } from 'vue';
import type { TransportRoute } from '@orions-frontier/shared';
import { apiClient } from '../../shared/api/api-client.js';
import { guarded } from '../../shared/lib/live.js';

const state = reactive<{ routes: TransportRoute[] }>({ routes: [] });

const refreshRoutes = () =>
  guarded(async () => {
    state.routes = await apiClient.get<TransportRoute[]>('/me/transport-routes');
  });

async function endRoute(id: string): Promise<void> {
  state.routes = await apiClient.delete<TransportRoute[]>(`/transport-routes/${id}`);
}

const transportStore = { state, refreshRoutes, endRoute };

/** Standing transport routes of the account; one-off transports live with the trips. */
export const useTransportStore = () => transportStore;
