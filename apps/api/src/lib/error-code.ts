/** The code of a driver or network error, e.g. `23505` or `ECONNREFUSED`; it names nobody. */
export const errorCode = (error: unknown): string | undefined =>
  typeof error === 'object' && error !== null && 'code' in error && typeof error.code === 'string'
    ? error.code
    : undefined;
