import type { FastifyRequest } from 'fastify';
import pino from 'pino';

/** Without the part that points at one connection: the last IPv4 number, all but three IPv6 groups. */
export const shortenIp = (ip: string): string =>
  ip.includes('.')
    ? ip.replace(/\d+$/, '0')
    : `${ip.split('::')[0]?.split(':').slice(0, 3).join(':') ?? ''}::`;

export const logger = pino({
  level: process.env['LOG_LEVEL'] || 'info',
  serializers: {
    // Replaces Fastify's, which logs the full address (see the privacy page).
    req: (request: FastifyRequest) => ({
      method: request.method,
      url: request.url,
      remoteAddress: shortenIp(request.ip),
    }),
  },
});
