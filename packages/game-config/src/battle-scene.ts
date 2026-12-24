/** How long the map plays a fought battle. Display only: the server decides a battle at once. */
export const BATTLE_SCENE = {
  MIN_SECONDS: 30,
  MAX_SECONDS: 90,
  /** Up to this many ships of both sides the scene takes the minimum. */
  BASE_SHIPS: 10,
  SECONDS_PER_DOUBLING: 10,
  /** Nobody docked: the wave only meets the station. */
  UNOPPOSED_SECONDS: 12,
} as const;

/** Seconds for a battle with this many ships on both sides together. */
export const battleSeconds = (ships: number): number =>
  Math.min(
    BATTLE_SCENE.MAX_SECONDS,
    BATTLE_SCENE.MIN_SECONDS +
      BATTLE_SCENE.SECONDS_PER_DOUBLING * Math.log2(Math.max(1, ships / BATTLE_SCENE.BASE_SHIPS))
  );
