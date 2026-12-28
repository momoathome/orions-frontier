/** Dependency rules of the frontend. Folders and rules: apps/frontend/src/README.md. */
const FEATURES = '^apps/frontend/src/features/';

module.exports = {
  forbidden: [
    {
      name: 'no-circular',
      severity: 'error',
      comment: 'No cycles, not even through index.ts or type-only imports.',
      from: {},
      to: { circular: true },
    },
    {
      name: 'feature-only-via-index',
      severity: 'error',
      comment: 'A feature is imported from outside only through its index.ts.',
      from: { path: `${FEATURES}([^/]+)/` },
      to: { path: FEATURES, pathNot: [`${FEATURES}$1/`, `${FEATURES}[^/]+/index\\.ts$`] },
    },
    {
      name: 'outside-only-via-index',
      severity: 'error',
      comment: 'App start, router and shared import features only through index.ts.',
      from: { path: '^apps/frontend/src/', pathNot: FEATURES },
      to: { path: FEATURES, pathNot: `${FEATURES}[^/]+/index\\.ts$` },
    },
    {
      name: 'no-own-index',
      severity: 'error',
      comment: 'Import directly within a feature, not through its own index.ts.',
      from: { path: `${FEATURES}([^/]+)/.+`, pathNot: `${FEATURES}[^/]+/index\\.ts$` },
      to: { path: `${FEATURES}$1/index\\.ts$` },
    },
    {
      name: 'shared-imports-no-feature',
      severity: 'error',
      comment: 'shared/ is the base and knows no features.',
      from: { path: '^apps/frontend/src/shared/' },
      to: { path: `${FEATURES}|^apps/frontend/src/[^/]+\\.(ts|vue)$|^apps/frontend/src/router/` },
    },
  ],
  options: {
    doNotFollow: { path: 'node_modules' },
    tsPreCompilationDeps: true,
    enhancedResolveOptions: {
      extensions: ['.ts', '.vue', '.js'],
    },
  },
};
