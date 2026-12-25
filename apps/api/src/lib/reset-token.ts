import { createHmac } from 'node:crypto';

declare module 'fastify' {
  interface FastifyInstance {
    /** Signs password reset links. */
    resetTokenKey: string;
  }
}

/** A key of its own, so a reset link never works as a login token or the other way round. */
export const resetTokenKey = (jwtSecret: string): string =>
  createHmac('sha256', jwtSecret).update('password-reset').digest('hex');
