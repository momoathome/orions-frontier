// Integration tests delete data such as every admin account; run them only on the throwaway
// database of `npm run test:integration` (compose.test.yaml), never on the dev world.
const TEST_DATABASE_NAME = 'orions_frontier_test';

const url = URL.parse(process.env['DATABASE_URL'] ?? '');
if (url?.pathname !== `/${TEST_DATABASE_NAME}`) {
  console.error(
    `Integration tests need the database ${TEST_DATABASE_NAME}. Run \`npm run test:integration\` from the repository root.`
  );
  process.exit(1);
}
