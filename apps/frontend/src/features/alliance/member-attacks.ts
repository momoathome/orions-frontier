import { computed } from 'vue';
import { useAuthStore } from '../auth/index.js';
import { useCombatStore } from '../combat/index.js';

/**
 * The alliance's combat reports (the server adds them during the own membership), without the
 * own, and the attacks still flying at members.
 */
export function useAllianceCombats() {
  const combat = useCombatStore();
  const auth = useAuthStore();
  const shared = computed(() =>
    combat.state.combats.filter(
      (r) => r.attackerUserId !== auth.user?.id && r.defenderUserId !== auth.user?.id
    )
  );
  const incoming = computed(() =>
    shared.value.filter((r) => r.status === 'traveling' && r.side === 'defender')
  );
  return { shared, incoming };
}
