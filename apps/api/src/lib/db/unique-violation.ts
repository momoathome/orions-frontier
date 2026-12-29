// Drizzle wraps driver errors; the Postgres code sits on the error or its cause.
const pgCode = (error: unknown): unknown =>
  typeof error === 'object' && error !== null && 'code' in error ? error.code : undefined;

/** Whether a query failed because a unique value is taken. The transaction is lost then. */
export const isUniqueViolation = (error: unknown): boolean =>
  pgCode(error) === '23505' ||
  (typeof error === 'object' &&
    error !== null &&
    'cause' in error &&
    pgCode(error.cause) === '23505');
