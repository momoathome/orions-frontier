import { spawnSync } from 'node:child_process';
import process from 'node:process';

// A Node script, because npm runs scripts through cmd on Windows, which knows neither `;` nor `$?`.
const compose = (...args) =>
  spawnSync(
    'docker',
    ['compose', '-f', 'compose.test.yaml', '-p', 'orions-frontier-test', ...args],
    { stdio: 'inherit' }
  ).status ?? 1;

const status = compose('run', '--build', '--rm', 'test-runner');
// Always remove the throwaway stack, but report how the tests ended.
compose('down');
process.exitCode = status;
