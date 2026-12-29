const codeOf = (error: unknown): unknown =>
  typeof error === 'object' && error !== null && 'code' in error ? error.code : undefined;

// Drizzle wraps driver errors; the Postgres code sits on the error or its cause.
const hasPgCode = (error: unknown, code: string): boolean =>
  codeOf(error) === code ||
  (typeof error === 'object' && error !== null && 'cause' in error && codeOf(error.cause) === code);

/** Whether a query failed because a unique value is taken. The transaction is lost then. */
export const isUniqueViolation = (error: unknown): boolean => hasPgCode(error, '23505');

/** Whether PostgreSQL gave up this transaction because it and another waited for each other. */
export const isDeadlock = (error: unknown): boolean => hasPgCode(error, '40P01');
