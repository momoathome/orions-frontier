import { ErrorResponseSchema } from '@orions-frontier/shared';
import type { FastifyPluginAsyncZod } from 'fastify-type-provider-zod';
import { z } from 'zod';

/**
 * Route plugin with the Zod type provider: `params`, `querystring` and `body` arrive typed.
 *
 * Response contract (docs/api-contract-plan.md): every route names a schema from
 * `@orions-frontier/shared` per status code in `schema.response` and appends `...errorResponses`.
 * The server only sends fields listed there; a response that does not match is a 500. Points in
 * time are ISO strings, empty 202/204 responses are `z.null()`.
 */
export const defineRoute = (plugin: FastifyPluginAsyncZod) => plugin;

/** Error responses of every route; the error handler writes them. */
export const errorResponses = { '4XX': ErrorResponseSchema, '5XX': ErrorResponseSchema } as const;

export const stationParams = z.object({ stationId: z.uuid() });
export const idParams = z.object({ id: z.uuid() });

/** Number of ships: limited to int4 because it is compared with integer columns (otherwise 500 instead of 400). */
export const shipAmount = z.number().int().min(1).max(2_147_483_647);
export const shipAmountQuery = z.coerce.number().int().min(1).max(2_147_483_647);

/** Only admins may bypass the scanner; the route checks the role. */
export const scannerBypassQuery = z.object({ scannerBypass: z.string().optional() });

export const chunkRangeQuery = scannerBypassQuery.extend({
  minChunkX: z.string().optional(),
  maxChunkX: z.string().optional(),
  minChunkY: z.string().optional(),
  maxChunkY: z.string().optional(),
});

/** One page of a list, newest first; `offset` skips the entries already loaded. */
export const pageQuery = z.object({
  limit: z.coerce.number().int().min(1).max(200).default(50),
  offset: z.coerce.number().int().min(0).max(10_000).default(0),
});

/** Login and registration per IP: slows down credential stuffing and expensive bcrypt rounds. */
export const AUTH_RATE_LIMIT = { max: 10, timeWindow: '1 minute' };

/** New accounts per IP: each one permanently takes a slot in the world. Failed attempts count too. */
export const REGISTER_RATE_LIMIT = { max: 10, timeWindow: '1 hour' };

/** Something a person wrote: trimmed, and not empty. */
export const writtenText = (max: number) =>
  z
    .string()
    .trim()
    .min(1)
    .max(max)
    // PostgreSQL cannot store it.
    .refine((text) => !text.includes('\0'), 'Must not contain a null character');
