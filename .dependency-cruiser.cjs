/** Dependency rules of the API. Layers and folders: apps/api/src/services/README.md. */
/**
 * Layers of the service folders, from bottom to top. A folder only imports folders of lower
 * layers, never of its own or a higher one. References upwards go through parameters or return
 * values, not through imports.
 */
const LAYERS = [
  [
    'auth',
    'research',
    'map',
    'logbook',
    'fleet',
    'notifications',
    'achievements',
    'feedback',
    'announcements',
  ],
  ['alliance', 'messages', 'absence'],
  ['station'],
  ['missions'],
  ['world', 'mining', 'combat', 'ranking', 'onboarding'],
  ['transport', 'account', 'contracts'],
  ['bot'],
  ['simulation', 'admin'],
];

module.exports = {
  forbidden: [
    {
      name: 'no-circular',
      severity: 'error',
      comment: 'No cycles.',
      from: {},
      to: { circular: true },
    },
    {
      name: 'services-only-via-index',
      severity: 'error',
      comment: 'A service folder is imported from outside only through its index.ts.',
      from: { path: '^apps/api/src/services/([^/]+)/' },
      to: {
        path: '^apps/api/src/services/',
        pathNot: ['^apps/api/src/services/$1/', '^apps/api/src/services/[^/]+/index\\.ts$'],
      },
    },
    {
      name: 'no-own-index',
      severity: 'error',
      comment: 'Import directly within a service folder, not through its own index.ts.',
      from: { path: '^apps/api/src/services/([^/]+)/.+' },
      to: { path: '^apps/api/src/services/$1/index\\.ts$' },
    },
    {
      name: 'outside-only-via-index',
      severity: 'error',
      comment: 'Routes, tools and app start import services only through index.ts.',
      from: { pathNot: '^apps/api/src/services/' },
      to: { path: '^apps/api/src/services/', pathNot: '^apps/api/src/services/[^/]+/index\\.ts$' },
    },
    {
      name: 'lib-is-base',
      severity: 'error',
      comment: 'lib is the base and knows neither services nor routes nor tools.',
      from: { path: '^apps/api/src/lib/' },
      to: {
        path: '^apps/api/src/(services|routes|tools|middleware|plugins)/|^apps/api/src/[^/]+\\.ts$',
      },
    },
    {
      name: 'repositories-only-data-access',
      severity: 'error',
      comment:
        'Repositories encapsulate database queries and know only lib and the repositories of their own module.',
      from: { path: '^apps/api/src/services/([^/]+)/repositories/' },
      to: {
        path: '^apps/api/src/(services|routes|tools|middleware|plugins)/|^apps/api/src/[^/]+\\.ts$',
        pathNot: '^apps/api/src/services/$1/repositories/',
      },
    },
    {
      name: 'own-repositories-only',
      severity: 'error',
      comment:
        'Every table belongs to one module. Other modules get its data through the index.ts of that module, never through its repositories.',
      from: { path: '^apps/api/src/services/([^/]+)/' },
      to: {
        path: '^apps/api/src/services/[^/]+/repositories/',
        pathNot: '^apps/api/src/services/$1/repositories/',
      },
    },
    {
      name: 'repositories-not-from-outside',
      severity: 'error',
      comment: 'Routes, tools, lib and app start never access repositories.',
      from: { pathNot: '^apps/api/src/services/' },
      to: { path: '^apps/api/src/services/[^/]+/repositories/' },
    },
    {
      name: 'services-query-via-repositories',
      severity: 'error',
      comment:
        'Services query the database only through their own repositories; schema and drizzle-orm only as types.',
      from: {
        path: '^apps/api/src/services/',
        pathNot: '^apps/api/src/services/[^/]+/repositories/',
      },
      to: {
        path: '^apps/api/src/lib/db/schema/|^node_modules/drizzle-orm/',
        dependencyTypesNot: ['type-only'],
      },
    },
    {
      name: 'services-not-from-entrypoints',
      severity: 'error',
      comment: 'Services know neither routes nor tools nor the app start.',
      from: { path: '^apps/api/src/services/' },
      to: { path: '^apps/api/src/(routes|tools)/|^apps/api/src/[^/]+\\.ts$' },
    },
    {
      name: 'routes-use-services',
      severity: 'error',
      comment:
        'Routes do not query the database themselves; services do (except the health check).',
      from: { path: '^apps/api/src/routes/', pathNot: '^apps/api/src/routes/health/' },
      to: { path: '^apps/api/src/lib/db/|^node_modules/drizzle-orm/' },
    },
    ...layerRules(),
    {
      name: 'nobody-imports-tools',
      severity: 'error',
      comment: 'Tools (playtest, reports) are entry points, not a building block.',
      from: { pathNot: '^apps/api/src/tools/' },
      to: { path: '^apps/api/src/tools/' },
    },
  ],
  options: {
    doNotFollow: { path: 'node_modules' },
    // Type-only imports count as a dependency too.
    tsPreCompilationDeps: true,
  },
};

function layerRules() {
  return LAYERS.flatMap((layer, i) =>
    layer.map((name) => ({
      name: `layer-${name}`,
      severity: 'error',
      comment: `services/${name} (layer ${i + 1}) only imports lower layers.`,
      from: { path: `^apps/api/src/services/${name}/` },
      to: {
        path: `^apps/api/src/services/(${LAYERS.slice(i).flat().join('|')})/`,
        pathNot: `^apps/api/src/services/${name}/`,
      },
    }))
  );
}
