import { spawnSync } from 'node:child_process';
import { closeSync, existsSync, openSync } from 'node:fs';
import process from 'node:process';

// Runs a production dump as a separate local game: restore, clean, and only then start the API.
const compose = (args, input = 'ignore') =>
  spawnSync(
    'docker',
    ['compose', '-f', 'compose.live-copy.yaml', '-p', 'orions-frontier-live-copy', ...args],
    { stdio: [input, 'inherit', 'inherit'] }
  ).status === 0;

const inDatabase = (file, ...command) => {
  const input = openSync(file, 'r');
  try {
    return compose(['exec', '-T', 'postgres', ...command], input);
  } finally {
    closeSync(input);
  }
};

const remove = () => compose(['down', '--volumes', '--remove-orphans']);
const target = ['-U', 'live_copy', '-d', 'orions_frontier_live_copy'];

const argument = process.argv[2];
if (argument === 'stop') {
  process.exitCode = remove() ? 0 : 1;
} else if (argument === undefined || !existsSync(argument)) {
  process.stderr.write(
    'Usage: npm run live-copy -- <dump file>   or   npm run live-copy -- stop\n' +
      (argument === undefined ? '' : `File not found: ${argument}\n`)
  );
  process.exitCode = 1;
} else {
  // Ctrl+C ends the running step; staying alive lets the uncleaned data be removed below.
  process.on('SIGINT', () => {});
  const cleaned =
    remove() &&
    compose(['up', '-d', '--wait', 'postgres']) &&
    inDatabase(
      argument,
      ...['pg_restore', ...target, '--no-owner', '--no-privileges', '--exit-on-error']
    ) &&
    inDatabase('scripts/live-copy.sql', 'psql', ...target, '--no-psqlrc', '--quiet');
  if (!cleaned) {
    const removed = remove();
    process.stderr.write(
      removed
        ? '\nThe copy failed and was removed again. Nothing was started.\n'
        : '\nThe copy failed AND could not be removed: it may hold personal data. ' +
            'Run `npm run live-copy -- stop`.\n'
    );
    process.exitCode = 1;
  } else if (compose(['up', '-d', '--build', '--wait'])) {
    process.stdout.write(
      '\nThe live copy runs at http://localhost:5273\n' +
        'Login: admin@live-copy.test / live-copy-password\n' +
        'Remove it with: npm run live-copy -- stop\n'
    );
  } else {
    process.stderr.write(
      '\nThe data is cleaned, but the game did not start. See:\n' +
        'docker compose -f compose.live-copy.yaml -p orions-frontier-live-copy logs api\n'
    );
    process.exitCode = 1;
  }
}
