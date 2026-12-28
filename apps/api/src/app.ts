import autoload from '@fastify/autoload';
import compress from '@fastify/compress';
import cors from '@fastify/cors';
import helmet from '@fastify/helmet';
import fastifyJwt from '@fastify/jwt';
import rateLimit from '@fastify/rate-limit';
import swagger from '@fastify/swagger';
import swaggerUi from '@fastify/swagger-ui';
import Fastify, { type FastifyBaseLogger } from 'fastify';
import {
  serializerCompiler,
  validatorCompiler,
  type ZodTypeProvider,
} from 'fastify-type-provider-zod';
import { join } from 'node:path';
import { constants as zlib } from 'node:zlib';
import { trustProxySchema } from './lib/env.js';
import { logger } from './lib/logger.js';
import { resetTokenKey } from './lib/reset-token.js';
import { describeRoute, swaggerOptions, swaggerUiOptions } from './lib/openapi.js';
import { strictSerializerCompiler } from './lib/response-serializer.js';
import { attachRealtimeServer } from './lib/realtime.js';
import { errorHandler } from './plugins/error-handler.js';
import { authenticate, authenticateRead, decorateApiTokens } from './middleware/auth.js';
import { findSessionUser } from './services/auth/index.js';

export async function buildApp(
  options: {
    jwtSecret?: string;
    logger?: boolean;
    realtime?: boolean;
    /** Tests: fail on fields outside a response schema instead of dropping them. */
    strictResponses?: boolean;
  } = {}
) {
  const jwtSecret = options.jwtSecret ?? process.env['JWT_SECRET'];
  if (!jwtSecret) throw new Error('JWT_SECRET is not defined');

  // Fastify's own type, so helpers can take the app as a plain FastifyInstance.
  const loggerInstance: FastifyBaseLogger =
    options.logger === false ? logger.child({}, { level: 'silent' }) : logger;
  const app = Fastify({
    loggerInstance,
    // Behind a proxy, rate limits key on the client's address instead of the proxy's.
    trustProxy: trustProxySchema.parse(process.env['TRUST_PROXY']),
  }).withTypeProvider<ZodTypeProvider>();

  app.setValidatorCompiler(validatorCompiler);
  app.setSerializerCompiler(
    options.strictResponses ? strictSerializerCompiler : serializerCompiler
  );

  // The API answers JSON only, so nothing may load or frame it; the app's CSP is in deploy/Caddyfile.
  await app.register(helmet, {
    contentSecurityPolicy: {
      useDefaults: false,
      directives: { defaultSrc: ["'none'"], frameAncestors: ["'none'"] },
    },
  });
  // Map chunks are large, repetitive JSON; brotli 4 shrinks them several times at little CPU.
  await app.register(compress, {
    threshold: 1_024,
    brotliOptions: { params: { [zlib.BROTLI_PARAM_QUALITY]: 4 } },
  });
  // Per IP over all routes, so a script cannot keep the server busy; far above what the map needs.
  // Routes that cost more or can be abused set their own `config.rateLimit`. Requests without a valid
  // login are turned away before they count; API tokens have their own limits (middleware/auth.ts).
  // known-limit: counted in memory per process; move it to a shared store with a second instance.
  await app.register(rateLimit, { max: 1_000, timeWindow: '1 minute' });
  decorateApiTokens(app);
  await app.register(cors, {
    // parseEnv requires CORS_ORIGIN in production; reflecting any origin is for local use only.
    // Bearer tokens, no cookies: credentials stay off.
    origin: process.env['CORS_ORIGIN'] || true,
    methods: ['GET', 'HEAD', 'PUT', 'PATCH', 'POST', 'DELETE', 'OPTIONS'],
  });
  app.setErrorHandler(errorHandler);
  await app.register(fastifyJwt, {
    secret: jwtSecret,
    sign: { expiresIn: process.env['JWT_EXPIRES_IN'] ?? '7d' },
  });
  app.decorate('resetTokenKey', resetTokenKey(jwtSecret));
  app.addHook('onRoute', (route) => {
    describeRoute(route, { login: authenticate, read: authenticateRead });
  });
  await app.register(swagger, swaggerOptions);
  await app.register(swaggerUi, swaggerUiOptions);
  await app.register(autoload, {
    dir: join(import.meta.dirname, 'routes'),
    options: { prefix: '/api' },
    dirNameRoutePrefix: true,
    routeParams: true,
    ignorePattern: /.*(test|spec).ts/,
  });

  if (options.realtime !== false) {
    attachRealtimeServer(app, async (session) => (await findSessionUser(session))?.role ?? null);
  }
  return app;
}
