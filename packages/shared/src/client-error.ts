import { z } from 'zod';

/** An unexpected error in the browser; no account, no input, no address parameters. */
export const ClientErrorRequestSchema = z.object({
  message: z.string().min(1).max(500),
  stack: z.string().max(4_000).optional(),
  path: z.string().max(200),
  release: z.string().max(64),
});
export type ClientErrorRequest = z.infer<typeof ClientErrorRequestSchema>;
