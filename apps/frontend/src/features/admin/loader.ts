import { shallowReactive, watch } from 'vue';
import { ApiError, apiErrorMessage } from '../../shared/api/api-client.js';

export interface Loader<T> {
  state: {
    data: T | null;
    loading: boolean;
    /** `missing`: there is nothing at this address, so trying again does not help. */
    error: { message: string; missing: boolean } | null;
  };
  reload: () => Promise<void>;
  /** Like `reload`, but a failure leaves what is there, for a page with an open window. */
  refresh: () => Promise<void>;
}

/**
 * Loads now and whenever `key` changes. Only the newest request counts, so a late answer never
 * replaces a newer one; until it arrives `data` keeps what was there.
 */
export function useLoader<K, T>(key: () => K, load: (key: K) => Promise<T>): Loader<T> {
  const state = shallowReactive<Loader<T>['state']>({ data: null, loading: true, error: null });
  let newest = 0;
  async function run(keepOnError: boolean) {
    newest += 1;
    const current = newest;
    state.loading = true;
    state.error = null;
    try {
      const data = await load(key());
      if (current === newest) state.data = data;
    } catch (error) {
      if (current !== newest || (keepOnError && state.data !== null)) return;
      state.error = {
        message: apiErrorMessage(error, 'The server did not answer'),
        missing: error instanceof ApiError && [400, 404].includes(error.status),
      };
    } finally {
      if (current === newest) state.loading = false;
    }
  }
  const reload = () => run(false);
  watch(key, reload, { immediate: true });
  return { state, reload, refresh: () => run(true) };
}
