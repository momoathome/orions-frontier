import type {
  FastifyInstance,
  FastifyReply,
  FastifyRequest,
  onRequestAsyncHookHandler,
} from 'fastify';
import {
  API_TOKEN_PREFIX,
  AppError,
  BACKGROUND_HEADER,
  ErrorCode,
  type JwtPayload,
} from '@orions-frontier/shared';
import { findApiTokenUser, findSessionUser, markUserSeen } from '../services/auth/index.js';

declare module '@fastify/jwt' {
  interface FastifyJWT {
    payload: JwtPayload;
    user: JwtPayload;
  }
}

declare module 'fastify' {
  interface FastifyInstance {
    /** Counts requests with API tokens, per account over all routes. */
    limitApiTokens: onRequestAsyncHookHandler;
    /** Counts them per address before the token is looked up, so made-up ones are limited too. */
    limitTokenLookups: onRequestAsyncHookHandler;
  }
  interface FastifyRequest {
    /** A tool with an API token, not the player in the game. */
    viaApiToken: boolean;
  }
}

/** Needs `@fastify/rate-limit`; its counter replaces the one per IP and route for these requests. */
export const decorateApiTokens = (app: FastifyInstance): void => {
  // One budget per account, however many tokens, addresses and routes its tools use.
  app.decorate(
    'limitApiTokens',
    app.rateLimit({ max: 120, keyGenerator: (request) => request.user.userId })
  );
  // Not `app.rateLimit`: only one of its handlers runs per request, and that is the one above.
  const countLookup = app.createRateLimit({ max: 1_000 });
  app.decorate('limitTokenLookups', async (request, reply) => {
    const count = await countLookup(request);
    if (count.isAllowed || !count.isExceeded) return;
    reply.header('retry-after', count.ttlInSeconds);
    throw new AppError(
      ErrorCode.RATE_LIMITED,
      `Rate limit exceeded, retry in ${count.ttlInSeconds} seconds`
    );
  });
  app.decorateRequest('viaApiToken', false);
};

const apiTokenOf = (request: FastifyRequest): string | null => {
  const token = /^Bearer\s+(\S+)$/i.exec(request.headers.authorization ?? '')?.[1];
  return token?.startsWith(API_TOKEN_PREFIX) ? token : null;
};

/**
 * Fastify preHandler — validates JWT and sets request.user.
 * Use as `preHandler: [authenticate]` on protected routes.
 * A valid token is not enough: the account must still be active with the
 * same password, and its current role counts.
 */
export const authenticate = async (
  request: FastifyRequest,
  _reply: FastifyReply
): Promise<void> => {
  if (apiTokenOf(request)) {
    throw new AppError(ErrorCode.FORBIDDEN, 'API tokens cannot use this route');
  }
  try {
    await request.jwtVerify();
  } catch {
    throw new AppError(ErrorCode.UNAUTHORIZED, 'Authentication required');
  }
  const user = await findSessionUser(request.user);
  if (!user) {
    throw new AppError(ErrorCode.UNAUTHORIZED, 'Authentication required');
  }
  request.user.role = user.role;
  // A tab nobody looks at keeps loading, but its player is away.
  if (!request.headers[BACKGROUND_HEADER]) await markUserSeen(user);
};

/** For every route under `/api/admin`: the login of an admin, never an API token. */
export const authenticateAdmin = async (
  request: FastifyRequest,
  reply: FastifyReply
): Promise<void> => {
  await authenticate(request, reply);
  if (request.user.role !== 'admin') throw new AppError(ErrorCode.FORBIDDEN, 'Admins only');
};

/**
 * Like `authenticate`, but also lets the player's read-only API tokens in. For GET routes about the
 * game only: messages, the alliance board, offers of a pact, the email address and settings stay with the login.
 */
export const authenticateRead: onRequestAsyncHookHandler = async function (request, reply) {
  const token = apiTokenOf(request);
  if (!token) return authenticate(request, reply);
  await this.limitTokenLookups(request, reply);
  const user = await findApiTokenUser(token);
  if (!user) {
    throw new AppError(ErrorCode.UNAUTHORIZED, 'Authentication required');
  }
  // Never more than a player, so an admin's token cannot bypass the scanner. The account does not
  // count as seen either: a tool that keeps polling must not keep an absent founder in office.
  request.user = { userId: user.id, role: 'player' };
  request.viaApiToken = true;
  await this.limitApiTokens(request, reply);
};
