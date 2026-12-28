/** What a fight costs and pays; the fight itself is resolved in apps/api/src/services/combat. */
export const COMBAT = {
  /** How steeply the winner's losses fall with its superiority; higher spares a clear winner more. */
  LOSS_EXPONENT: 1.5,
  /** Share of every unprotected resource a won wave takes, up to its cargo space. */
  LOOT_SHARE: 0.3,
  /** Share of a lost ship's build cost left in its debris. */
  SHIP_DEBRIS_SHARE: 0.3,
  /** Share of the resources invested in buildings and defense that a destroyed station leaves. */
  STATION_DEBRIS_SHARE: 0.2,
} as const;
