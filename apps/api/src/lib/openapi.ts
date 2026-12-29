import type { FastifyDynamicSwaggerOptions } from '@fastify/swagger';
import type { FastifySwaggerUiOptions } from '@fastify/swagger-ui';
import type { RouteOptions } from 'fastify';
import { jsonSchemaTransform, jsonSchemaTransformObject } from 'fastify-type-provider-zod';
import { z } from 'zod';
import { realtimeEventSchemas } from '@orions-frontier/shared';

export const DOCS_PREFIX = '/api/docs';
const ADMIN_PREFIX = '/api/admin/';

const capitalize = (part: string) => part.charAt(0).toUpperCase() + part.slice(1);
const camel = (segment: string) => segment.split('-').map(capitalize).join('');

/** `GET /api/stations/:stationId/buildings` → `getStationsByStationIdBuildings`; stable and unique. */
export const operationIdFor = (method: string, url: string): string =>
  method.toLowerCase() +
  url
    .replace(/^\/api/, '')
    .split('/')
    .filter(Boolean)
    .map((segment) =>
      segment.startsWith(':') ? `By${capitalize(segment.slice(1))}` : camel(segment)
    )
    .join('');

/**
 * Fills the OpenAPI metadata every route would otherwise repeat: tag from the first path segment,
 * operationId from method and path, and what may sign in: the login on every route that runs
 * `auth.login`, API tokens as well where it runs `auth.read`. Admin routes stay out of the docs, and
 * their schemas carry no `.meta({ id })`, because every named schema becomes a component.
 */
export const describeRoute = (route: RouteOptions, auth: { login: object; read: object }): void => {
  const method = Array.isArray(route.method) ? route.method[0] : route.method;
  if (!route.url.startsWith('/api/') || route.url.startsWith(DOCS_PREFIX) || method === 'HEAD')
    return;
  if (route.url.startsWith(ADMIN_PREFIX)) {
    route.schema = { ...route.schema, hide: true };
    return;
  }
  const tag = route.url.split('/')[2];
  const hooks: object[] = [route.onRequest ?? []].flat();
  const read = hooks.includes(auth.read);
  route.schema = {
    operationId: operationIdFor(method ?? 'get', route.url),
    ...(tag ? { tags: [tag] } : {}),
    ...(read || hooks.includes(auth.login)
      ? { security: [{ bearerAuth: [] }, ...(read ? [{ apiToken: [] }] : [])] }
      : {}),
    ...route.schema,
  };
};

const RESPONSE_DESCRIPTIONS: Record<string, string> = {
  '200': 'OK',
  '201': 'Created',
  '202': 'Accepted; the work runs in the background',
  '204': 'No content',
  '503': 'Service unavailable',
  '4XX': 'Client error',
  '5XX': 'Server error',
};

/** Zod-to-JSON per route, plus a readable description for every documented status code. */
const transform: typeof jsonSchemaTransform = (document) => {
  const result = jsonSchemaTransform(document);
  const { response } = result.schema;
  if (typeof response !== 'object' || response === null) return result;
  for (const [status, schema] of Object.entries(response)) {
    const description = RESPONSE_DESCRIPTIONS[status];
    if (description) Reflect.set(response, status, { description, ...schema });
  }
  return result;
};

/** Every live event as one component, since OpenAPI has no place for WebSocket messages. */
const realtimeMessage = () => ({
  description: 'A live event the server sends over the WebSocket.',
  oneOf: Object.entries(realtimeEventSchemas).map(([type, payload]) => {
    const { $schema: _, ...schema } = z.toJSONSchema(
      z.object({
        type: z.literal(type),
        payload,
        timestamp: z.number().describe('Milliseconds since 1970.'),
      })
    );
    return { title: type, ...schema };
  }),
});

/**
 * Adds the live events and drops `…Input` components nothing refers to; zod registers both variants
 * of every schema.
 */
const transformObject: typeof jsonSchemaTransformObject = (document) => {
  const spec = jsonSchemaTransformObject(document);
  const schemas = 'components' in spec ? spec.components?.schemas : undefined;
  if (!schemas) return spec;
  Reflect.set(schemas, 'RealtimeMessage', realtimeMessage());
  let removed = true;
  while (removed) {
    removed = false;
    const used = JSON.stringify({ paths: spec.paths, schemas });
    for (const name of Object.keys(schemas)) {
      if (name.endsWith('Input') && !used.includes(`"#/components/schemas/${name}"`)) {
        Reflect.deleteProperty(schemas, name);
        removed = true;
      }
    }
  }
  return spec;
};

const DESCRIPTION = `Persistent shared-world idle game. Every answer follows the response schema shown here; scanner-limited fields are filtered on the server.

**Tools and wikis** may use this API: \`GET /api/game-data\` without a login, everything else with the player's own account. The rules are in section 2a of the [license](https://github.com/momoathome/orions-frontier/blob/main/LICENSE.en). There is no version guarantee yet: fields and routes can change with any release. Web pages on other domains can load only \`/api/game-data\`, CORS blocks the rest; scripts, apps and extensions can use everything.

## Signing in

**Tools** should use an API token. The player creates it in the game under Settings › Account and can revoke it there, so a tool never needs the password. It only reads: every route that lists \`apiToken\` accepts it, all others answer 403. Messages, the alliance board, offers of a pact and the email address stay closed. A token is valid for a year, and an account can have five.

\`POST /api/auth/login\` returns the token of the game itself, which can do everything and is valid for 7 days.

Send either one as \`Authorization: Bearer <token>\`. A changed password ends all of them.

## Units and names

- Times are ISO 8601 in UTC, durations are seconds unless the field name says otherwise (\`travelHours\`).
- Positions, distances and ranges are world units. A ship covers its \`speed\` × 80 world units per hour.
- Mining rates are resource units per hour and ship, cargo is resource units per ship.
- Launching an *attack* creates a *combat*. Both have the same id, in reports, the logbook and live events.

## Errors

Every error has the body \`{ "error": { "code", "message", "details"? } }\`. Decide by \`code\`; the message is for people.

| Status | Code |
| --- | --- |
| 400 | \`VALIDATION_ERROR\`, \`INVALID_INPUT\` |
| 401 | \`UNAUTHORIZED\` (token missing or expired), \`INVALID_CREDENTIALS\` (wrong password; a token stays valid) |
| 403 | \`FORBIDDEN\` (also an API token on a route that is closed to it, and a login to a locked account) |
| 404 | \`NOT_FOUND\` |
| 409 | \`ALREADY_EXISTS\` |
| 429 | \`RATE_LIMITED\` |
| 500 | \`INTERNAL_ERROR\` |

## Limits

With API tokens 120 requests per minute for each account, over all its tokens and routes, and 1,000 for each IP address. Otherwise 1,000 per minute for each IP address, over all routes; the game data (60), signing in, registering and a few other routes count on their own and allow less. The headers \`x-ratelimit-remaining\` and \`retry-after\` say how much is left and when to go on.

## Live events

Open a WebSocket at \`/ws\` on the same host and send \`{ "type": "authenticate", "payload": { "token": "…" } }\` within 10 seconds, with the token from the login; API tokens do not work here yet. The server answers with \`authenticated\` and then sends messages as described by the \`RealtimeMessage\` schema:

${Object.entries(realtimeEventSchemas)
  .map(([type, { description }]) => `- \`${type}\`: ${description ?? ''}`)
  .join('\n')}

Events only say that something changed and are not repeated after a lost connection, so load the state again after reconnecting. Send \`{ "type": "ping" }\` now and then; the answer is \`pong\`. The server closes with 4401 (token not valid), 4408 (no sign-in in time) or 1013 (try again later, or more than 10 connections for one account).`;

/** Options for `@fastify/swagger`; register it before the routes so it sees every one. */
export const swaggerOptions: FastifyDynamicSwaggerOptions = {
  openapi: {
    openapi: '3.1.0',
    info: {
      title: "Orion's Frontier API",
      version: '0.1.0',
      description: DESCRIPTION,
    },
    components: {
      securitySchemes: {
        bearerAuth: {
          type: 'http',
          scheme: 'bearer',
          bearerFormat: 'JWT',
          description: 'The token from `POST /api/auth/login`.',
        },
        apiToken: {
          type: 'http',
          scheme: 'bearer',
          description: 'A read-only API token from the account settings.',
        },
      },
    },
  },
  transform,
  transformObject,
};

/** The docs page brings its own CSP; the rest of the API keeps `default-src 'none'`. */
export const swaggerUiOptions: FastifySwaggerUiOptions = {
  routePrefix: DOCS_PREFIX,
  staticCSP: true,
};
