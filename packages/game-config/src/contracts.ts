/** Daily contracts of the Orion Relay (docs/daily-contracts.md). Starting values for a playtest. */
export const CONTRACTS = {
  OFFERS_PER_DAY: 5,
  ACCEPTED_PER_DAY: 3,
  /** The Relay opens with this chapter of the beginner missions claimed, or after these hours. */
  OPENS: { CHAPTER: 1, HOURS: 24 },
  MAX_PER_KIND: 2,
  /** As long as the player's state allows it. */
  MIN_KINDS: 3,

  /** Effort: hours of the player's own income that a contract diverts. */
  EFFORT: {
    MIN: 1,
    MAX: 6,
    /** Levels and ships are bundled until they reach this. */
    BUNDLE: 2,
    /** Upgrades end this far above the station's middle building, or `STRETCH` if that stays below `MIN`. */
    LEVELS_ABOVE: 1,
    STRETCH: 3,
    /** At most `MAX_LARGE` offers lie above `LARGE`, so three contracts stay within 16 hours. */
    LARGE: 4,
    MAX_LARGE: 2,
  },
  /** Kyber and Astatine against the basic resources, in costs, income and rewards. */
  RARE_WEIGHT: 10,
  /** Least income by influence, highest step first; for players who mine little. */
  INCOME_FLOORS: [
    { influence: 10_000, perHour: 3_500 },
    { influence: 3_000, perHour: 2_500 },
    { influence: 1_000, perHour: 1_750 },
    { influence: 300, perHour: 1_500 },
    { influence: 0, perHour: 1_000 },
  ],

  /** The five offers change at this hour, UTC. */
  DAY_STARTS_AT: 4,
  /**
   * The mining rate is measured over `LONG`, for a younger station since it was founded, and over
   * `RECENT`. The higher one counts, or a fast-growing player would fulfil contracts by playing on.
   */
  RATE_HOURS: { RECENT: 6, LONG: 72 },

  /** Time to fulfil a contract; levels add their own duration. */
  HOURS: 24,
  /** Time to collect a fulfilled contract, after its deadline. */
  COLLECT_HOURS: 7 * 24,
  MINING: {
    /** Only resources up to this share of the mining rate are asked for. */
    MAX_SHARE: 0.4,
    PACE: 1.5,
    /** Least share asked for; Kyber and Astatine only follow `PACE`. */
    MIN_TARGET_SHARE: 0.25,
    /** Two mining contracts together leave some of the fleet free. */
    MAX_TOTAL_SHARE: 0.9,
  },

  /** Part of the miners a player can be expected to move to pay for a contract. */
  MOVABLE_MINING: 0.5,

  /** Above `MANY` ships, only as many as `EFFORT.MIN` takes are asked for, and never more than `MAX`. */
  SHIPS_ASKED: { MANY: 20, MAX: 50 },

  REWARD: {
    /** Three usual contracts together pay two to three hours of income, the largest ones up to eight. */
    SHARE_OF_EFFORT: 0.5,
    /** No resource comes in more than these hours of mining it; the other ones pay the rest. */
    MAX_HOURS_OF_ONE: 6,
    /** To correct a kind that turns out too easy or too tedious. */
    KIND_FACTOR: { mining: 1, building: 1, research: 1, defense: 1, shipyard: 1 },
    MAX_SHIP_SHARE: 0.5,
    MAX_SHIPS: 5,
    MAX_MINERS: 2,
    /** Least part of its goal that a grant covers. */
    MIN_GRANT_COVER: 0.2,
    /** Kyber and Astatine: a noticeable amount or none at all. */
    MAX_RARE_SHARE: 0.5,
    MIN_RARE_AMOUNT: 100,
    /** Ships and single resources below this part of the value are left out. */
    MIN_PART: 0.1,
  },
} as const;
