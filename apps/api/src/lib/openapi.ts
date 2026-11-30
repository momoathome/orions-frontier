import type { FastifyDynamicSwaggerOptions } from '@fastify/swagger';
import type { FastifySwaggerUiOptions } from '@fastify/swagger-ui';
import type { RouteOptions } from 'fastify';
import { jsonSchemaTransform, jsonSchemaTransformObject } from 'fastify-type-provider-zod';

export const DOCS_PREFIX = '/api/docs';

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
 * operationId from method and path, and bearer auth where the route runs `authenticate`.
 */
export const describeRoute = (route: RouteOptions, authenticate: object): void => {
  const method = Array.isArray(route.method) ? route.method[0] : route.method;
  if (!route.url.startsWith('/api/') || route.url.startsWith(DOCS_PREFIX) || method === 'HEAD')
    return;
  const tag = route.url.split('/')[2];
  route.schema = {
    operationId: operationIdFor(method ?? 'get', route.url),
    ...(tag ? { tags: [tag] } : {}),
    ...([route.onRequest].flat().some((hook) => hook === authenticate)
      ? { security: [{ bearerAuth: [] }] }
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

/** Drops `…Input` components nothing refers to; zod registers both variants of every schema. */
const transformObject: typeof jsonSchemaTransformObject = (document) => {
  const spec = jsonSchemaTransformObject(document);
  const schemas = 'components' in spec ? spec.components?.schemas : undefined;
  if (!schemas) return spec;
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

/** Options for `@fastify/swagger`; register it before the routes so it sees every one. */
export const swaggerOptions: FastifyDynamicSwaggerOptions = {
  openapi: {
    openapi: '3.1.0',
    info: {
      title: "Orion's Frontier API",
      version: '0.1.0',
      description:
        'Persistent shared-world idle game. Every answer follows the response schema shown here; ' +
        'scanner-limited fields are filtered on the server.',
    },
    components: {
      securitySchemes: { bearerAuth: { type: 'http', scheme: 'bearer', bearerFormat: 'JWT' } },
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
