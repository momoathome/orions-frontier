export const MESSAGES = {
  BODY_MAX: 2_000,
  /** Older messages of a pair are deleted when a new one is written. */
  KEPT_PER_PAIR: 500,
  PAGE: 50,
  PREVIEW: 120,
  /** Messages one player may send per minute. */
  PER_MINUTE: 20,
} as const;
