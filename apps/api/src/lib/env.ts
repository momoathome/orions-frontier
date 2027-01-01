import type { FastifyServerOptions } from 'fastify';
import { z } from 'zod';

/** Placeholders from compose.yaml and .env.example; anyone can sign tokens with them. */
const DEV_JWT_SECRETS = new Set([
  'local-development-secret',
  'change-this-in-production-to-a-secure-random-string',
]);

/** From compose.yaml; anyone could send notifications in our name with it. */
const DEV_VAPID_PUBLIC_KEY =
  'BIzA34BdAAulTHJw7HVvV1ogAsM6i4B-8j9DXAIOf6WuP7O13DeMwgxuI0olVgWyAIyaGpWRDfNaKcUiEHAaWjY';

const DEV_ADMIN_PASSWORD = 'change-this-admin-password';

/**
 * Fastify's trustProxy: "true"/"false", a hop count, or a comma list of proxy IPs/CIDRs. Off by
 * default: without a proxy, a client could fake its address via X-Forwarded-For.
 */
export const trustProxySchema = z
  .string()
  .trim()
  .optional()
  .transform((value): FastifyServerOptions['trustProxy'] => {
    if (!value || value === 'false') return false;
    if (value === 'true') return true;
    if (!/^\d+$/.test(value)) return value;
    const hops = Number(value);
    return (_address, hop) => hop < hops;
  });

/** Compose passes unset variables as empty strings. */
const blankAsUnset = z.literal('').transform(() => undefined);

const envSchema = z
  .object({
    ADMIN_EMAIL: z.union([blankAsUnset, z.email().toLowerCase()]).optional(),
    ADMIN_PASSWORD: z.union([blankAsUnset, z.string().min(12).max(128)]).optional(),
    NODE_ENV: z.enum(['development', 'production', 'test']).default('production'),
    DATABASE_URL: z.url(),
    JWT_SECRET: z.string().min(16),
    JWT_EXPIRES_IN: z.string().min(1).default('7d'),
    API_PORT: z.coerce.number().int().positive().default(3000),
    API_HOST: z.string().min(1).default('0.0.0.0'),
    CORS_ORIGIN: z.string().min(1).optional(),
    // Password reset mails, read by lib/mail.ts.
    APP_URL: z.union([blankAsUnset, z.url()]).optional(),
    SMTP_URL: z.union([blankAsUnset, z.url({ protocol: /^smtps?$/ })]).optional(),
    MAIL_FROM: z.union([blankAsUnset, z.string().min(3)]).optional(),
    // Notifications outside the tab, read by lib/push.ts.
    VAPID_PUBLIC_KEY: z.union([blankAsUnset, z.string().regex(/^[\w-]{87}$/)]).optional(),
    VAPID_PRIVATE_KEY: z.union([blankAsUnset, z.string().regex(/^[\w-]{43}$/)]).optional(),
    TRUST_PROXY: trustProxySchema,
    // Read by WORLD_CONFIG; validated here so production cannot start on the public default.
    WORLD_SEED: z.string().min(16).optional(),
    // Dev time-lapse, read by gameNow().
    TIME_LAPSE_SCALE: z.coerce.number().min(1).optional(),
    TIME_LAPSE_STARTED_AT: z.coerce.number().int().positive().optional(),
    // The commit that runs, for the admin panel.
    RELEASE: z.string().optional(),
    LOG_LEVEL: z
      .enum(['fatal', 'error', 'warn', 'info', 'debug', 'trace', 'silent'])
      .default('info'),
  })
  .refine((env) => (env.ADMIN_EMAIL === undefined) === (env.ADMIN_PASSWORD === undefined), {
    path: ['ADMIN_PASSWORD'],
    error: 'ADMIN_EMAIL and ADMIN_PASSWORD must be set together',
  })
  .refine((env) => env.NODE_ENV !== 'production' || env.ADMIN_PASSWORD !== DEV_ADMIN_PASSWORD, {
    path: ['ADMIN_PASSWORD'],
    error: 'needs its own value in production, no placeholder',
  })
  .refine((env) => env.NODE_ENV !== 'production' || env.CORS_ORIGIN !== undefined, {
    path: ['CORS_ORIGIN'],
    error: 'required in production, otherwise every origin may call the API',
  })
  .refine(
    (env) =>
      env.NODE_ENV !== 'production' ||
      (env.APP_URL !== undefined && env.SMTP_URL !== undefined && env.MAIL_FROM !== undefined),
    {
      path: ['SMTP_URL'],
      error: 'APP_URL, SMTP_URL and MAIL_FROM are required in production for password reset mails',
    }
  )
  .refine(
    (env) =>
      env.NODE_ENV !== 'production' ||
      (env.VAPID_PUBLIC_KEY !== undefined &&
        env.VAPID_PRIVATE_KEY !== undefined &&
        env.VAPID_PUBLIC_KEY !== DEV_VAPID_PUBLIC_KEY),
    {
      path: ['VAPID_PUBLIC_KEY'],
      error: 'VAPID_PUBLIC_KEY and VAPID_PRIVATE_KEY need their own values in production',
    }
  )
  .refine((env) => env.NODE_ENV !== 'production' || env.WORLD_SEED !== undefined, {
    path: ['WORLD_SEED'],
    error: 'required in production, otherwise anyone can compute the map from the public seed',
  })
  .refine((env) => env.NODE_ENV !== 'production' || env.TIME_LAPSE_SCALE === undefined, {
    path: ['TIME_LAPSE_SCALE'],
    error: 'not allowed in production, it moves every timestamp into the future',
  })
  .refine((env) => env.TIME_LAPSE_SCALE === undefined || env.TIME_LAPSE_STARTED_AT !== undefined, {
    path: ['TIME_LAPSE_STARTED_AT'],
    error: 'required with TIME_LAPSE_SCALE',
  })
  .refine(
    (env) =>
      env.NODE_ENV !== 'production' ||
      (env.JWT_SECRET.length >= 32 && !DEV_JWT_SECRETS.has(env.JWT_SECRET)),
    { path: ['JWT_SECRET'], error: 'needs 32+ random characters in production, no placeholder' }
  );

export type Env = z.infer<typeof envSchema>;

/** Validates process.env once at startup so misconfiguration fails before any I/O. */
export function parseEnv(source: NodeJS.ProcessEnv = process.env): Env {
  const result = envSchema.safeParse(source);
  if (!result.success) {
    const issues = result.error.issues.map((issue) => `${issue.path.join('.')}: ${issue.message}`);
    throw new Error(`Invalid environment configuration:\n${issues.join('\n')}`);
  }
  return result.data;
}
