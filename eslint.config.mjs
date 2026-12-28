// Lint rules for API and frontend; dependency-cruiser checks the module boundaries.
import { fileURLToPath } from 'node:url';
import { globalIgnores } from 'eslint/config';
import { defineConfigWithVueTs, vueTsConfigs } from '@vue/eslint-config-typescript';
import pluginVue from 'eslint-plugin-vue';
import skipFormatting from '@vue/eslint-config-prettier/skip-formatting';

const typescriptRules = {
  // Route plugins are async by Fastify convention, even without await.
  '@typescript-eslint/require-await': 'off',
  '@typescript-eslint/no-unused-vars': [
    'error',
    { argsIgnorePattern: '^_', varsIgnorePattern: '^_' },
  ],
  '@typescript-eslint/consistent-type-imports': 'error',
  // No `as` except `as const`; exceptions need an eslint-disable with a reason.
  '@typescript-eslint/consistent-type-assertions': ['error', { assertionStyle: 'never' }],
  '@typescript-eslint/switch-exhaustiveness-check': [
    'error',
    { considerDefaultExhaustiveForUnions: true },
  ],
  '@typescript-eslint/restrict-template-expressions': ['error', { allowNumber: true }],
  // `value || null` deliberately turns empty input into `null`.
  '@typescript-eslint/prefer-nullish-coalescing': [
    'error',
    { ignorePrimitives: { string: true, number: true } },
  ],
  // After dmmulroy/anti-slop: do not widen values of a known type to `unknown`, do not mock dependencies away.
  'no-restricted-syntax': [
    'error',
    {
      // Exempt: the subject of a type guard and error parameters (`error`, `cause`).
      selector:
        ":function:not([returnType.typeAnnotation.type='TSTypePredicate']) > Identifier.params[name!=/^(error|cause)$/] > TSTypeAnnotation > TSUnknownKeyword, :function > AssignmentPattern.params > Identifier.left > TSTypeAnnotation > TSUnknownKeyword",
      message:
        'No `unknown` parameter; accept the real type or check at the boundary with Zod or a type guard.',
    },
    {
      // Generic constraints (`T extends Record<string, unknown>`) stay allowed.
      selector:
        "TSTypeAnnotation > TSTypeReference[typeName.name='Record'] > TSTypeParameterInstantiation > :matches(TSUnknownKeyword, TSObjectKeyword), TSIndexSignature > TSTypeAnnotation > :matches(TSUnknownKeyword, TSObjectKeyword)",
      message:
        'No open dictionary (`Record<string, unknown>`); use a concrete type, `satisfies` or `Partial<…>`.',
    },
    {
      selector:
        "CallExpression > MemberExpression.callee:matches([object.name=/^(vi|jest)$/][property.name=/^(mock|doMock|unstable_mockModule)$/], [property.name='module']:matches([object.name='mock'], [object.property.name='mock']))",
      message:
        'No module mocking; pass the dependency as a parameter or plugin and really replace it in the test.',
    },
  ],
};

const vueRules = {
  'vue/block-order': ['error', { order: ['script', 'template', 'style'] }],
  'vue/multi-word-component-names': 'off',
  // Vue 3 style that `flat/recommended` does not cover.
  'vue/component-api-style': ['error', ['script-setup']],
  'vue/component-name-in-template-casing': ['error', 'PascalCase'],
  'vue/no-undef-components': ['error', { ignorePatterns: ['RouterLink', 'RouterView'] }],
  'vue/no-unused-emit-declarations': 'error',
  'vue/no-unused-refs': 'error',
  'vue/no-useless-mustaches': 'error',
  'vue/no-useless-v-bind': 'error',
  'vue/no-v-html': 'error',
  'vue/prefer-true-attribute-shorthand': 'error',
  'vue/define-macros-order': [
    'error',
    { order: ['defineProps', 'defineModel', 'defineEmits', 'defineSlots'] },
  ],
  'vue/html-button-has-type': 'error',
  'vue/prefer-use-template-ref': 'error',
  'vue/require-explicit-slots': 'error',
  // Reactivity: do not unwrap props and refs in the root scope of setup.
  'vue/define-props-destructuring': 'error',
  'vue/no-ref-object-reactivity-loss': 'error',
  'vue/no-setup-props-reactivity-loss': 'error',
  'vue/no-unused-properties': 'error',
  'vue/require-macro-variable-name': 'error',
  'vue/require-typed-object-prop': 'error',
  'vue/require-typed-ref': 'error',
  'vue/block-lang': ['error', { script: { lang: 'ts' } }],
  'vue/no-duplicate-attr-inheritance': 'error',
  'vue/no-empty-component-block': 'error',
  'vue/no-import-compiler-macros': 'error',
  'vue/prefer-define-options': 'error',
  // Template
  'vue/custom-event-name-casing': 'error',
  'vue/no-implicit-coercion': 'error',
  'vue/no-literals-in-template': 'error',
  'vue/no-multiple-objects-in-class': 'error',
  'vue/no-negated-v-if-condition': 'error',
  'vue/no-static-inline-styles': 'error',
  'vue/no-template-target-blank': 'error',
  'vue/no-undef-directives': 'error',
  'vue/no-use-v-else-with-v-for': 'error',
  'vue/no-v-text': 'error',
  'vue/prefer-v-model': 'error',
  'vue/slot-name-casing': 'error',
  // Core rules that ESLint itself only checks in <script>.
  'vue/eqeqeq': 'error',
  'vue/no-console': 'error',
  'vue/no-constant-condition': 'error',
  'vue/no-useless-concat': 'error',
  'vue/object-shorthand': 'error',
  'vue/prefer-template': 'error',
  // The typescript-eslint rules only see `<script>`; this applies in the template.
  'vue/no-restricted-syntax': [
    'error',
    {
      selector: "VElement TSAsExpression:not([typeAnnotation.typeName.name='const'])",
      message: 'No `as` in the template; settle the type in <script>.',
    },
    {
      selector: 'VElement TSNonNullExpression',
      message: 'No `!` in the template; check the value in <script>.',
    },
    // Logic belongs in <script>: the template only binds values and calls handlers.
    {
      selector:
        "VElement > VExpressionContainer ArrowFunctionExpression, VAttribute[directive=true][key.name.name!='on'] ArrowFunctionExpression",
      message:
        'No callbacks (map/filter/…) in the template; move them to <script> as a computed or function.',
    },
    {
      selector:
        "VOnExpression[body.length>1], VAttribute[key.name.name='on'] ArrowFunctionExpression > BlockStatement",
      message: 'Move handlers with several statements to <script> as a function.',
    },
    {
      selector: 'VElement ConditionalExpression ConditionalExpression',
      message: 'No nested `?:` in the template; move it to <script>.',
    },
    {
      selector: 'VElement NewExpression',
      message: 'No `new` in the template; compute the value in <script>.',
    },
  ],
  // Optional props are already clear from the type (`?`).
  'vue/require-default-prop': 'off',
  'vue/define-props-declaration': ['error', 'type-based'],
  'vue/define-emits-declaration': ['error', 'type-literal'],
};

export default defineConfigWithVueTs(
  { name: 'app/files-to-lint', files: ['**/*.{ts,mts,vue}'] },
  globalIgnores([
    '**/dist/**',
    '**/node_modules/**',
    '**/coverage/**',
    '**/*.config.*',
    'scripts/**',
  ]),
  pluginVue.configs['flat/recommended'],
  vueTsConfigs.strictTypeChecked,
  vueTsConfigs.stylisticTypeChecked,
  skipFormatting,
  {
    // Without a fixed root directory typescript-eslint guesses wrong in the monorepo.
    languageOptions: {
      parserOptions: { tsconfigRootDir: fileURLToPath(new URL('.', import.meta.url)) },
    },
    rules: typescriptRules,
  },
  { files: ['apps/frontend/**/*.{ts,vue}'], rules: vueRules },
  {
    files: ['apps/api/test/**/*.ts'],
    rules: { '@typescript-eslint/no-floating-promises': 'off' },
  },
  {
    // Tests, seed and playtest work with data they created themselves.
    files: ['apps/api/test/**/*.ts', 'apps/api/src/seed.ts'],
    rules: { '@typescript-eslint/no-non-null-assertion': 'off' },
  },
  {
    // ESLint does not know the type parameter from `<script generic>` and takes `<T>` for the default.
    files: ['**/*.vue'],
    rules: { '@typescript-eslint/no-unnecessary-type-arguments': 'off' },
  }
);
