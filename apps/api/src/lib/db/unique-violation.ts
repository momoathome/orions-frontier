import { errorCode } from '../error-code.js';

// Drizzle wraps driver errors; the Postgres code sits on the error or its cause.
const hasPgCode = (error: unknown, code: string): boolean =>
  errorCode(error) === code ||
  (typeof error === 'object' &&
    error !== null &&
    'cause' in error &&
    errorCode(error.cause) === code);

/** Whether a query failed because a unique value is taken. The transaction is lost then. */
export const isUniqueViolation = (error: unknown): boolean => hasPgCode(error, '23505');

/** Whether PostgreSQL gave up this transaction because it and another waited for each other. */
export const isDeadlock = (error: unknown): boolean => hasPgCode(error, '40P01');
