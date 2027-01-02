import type { FastifyRequest } from 'fastify';
import pino from 'pino';
import { z } from 'zod';
import type { AdminErrorSource } from '@orions-frontier/shared';

/** Of pino; fatal errors are above. */
const ERROR_LEVEL = 50;

/** Without the part that points at one connection: the last IPv4 number, all but three IPv6 groups. */
export const shortenIp = (ip: string): string =>
  ip.includes('.')
    ? ip.replace(/\d+$/, '0')
    : `${ip.split('::')[0]?.split(':').slice(0, 3).join(':') ?? ''}::`;

/** What the route for browser errors logs. */
const BrowserErrorSchema = z.object({ clientError: z.object({ message: z.string() }) });

export interface LoggedError {
  source: AdminErrorSource;
  message: string;
}

/**
 * What an error is counted as: the fixed text of the log call where there is one. The message of its
 * cause stays in the log, because it can hold the words of a player.
 */
export function describeError([first, second]: readonly unknown[]): LoggedError {
  const browser = BrowserErrorSchema.safeParse(first);
  if (browser.success) return { source: 'browser', message: browser.data.clientError.message };
  const message =
    typeof second === 'string' ? second : first instanceof Error ? first.message : first;
  return { source: 'server', message: typeof message === 'string' ? message : 'Unknown error' };
}

let errorListener: ((error: LoggedError) => void) | null = null;
/** Hears of every logged error; null ends it. */
export const onErrorLogged = (listener: typeof errorListener): void => {
  errorListener = listener;
};

export const logger = pino({
  level: process.env['LOG_LEVEL'] || 'info',
  hooks: {
    logMethod(args, method, level) {
      if (level >= ERROR_LEVEL) errorListener?.(describeError(args));
      method.apply(this, args);
    },
  },
  serializers: {
    // Replaces Fastify's, which logs the full address (see the privacy page).
    req: (request: FastifyRequest) => ({
      method: request.method,
      url: request.url,
      remoteAddress: shortenIp(request.ip),
    }),
  },
});
