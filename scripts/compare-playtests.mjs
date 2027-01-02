import { readFile } from 'node:fs/promises';

// Compares groups of playtest reports: `label=report.json,report.json` per group, oldest first.
const groups = process.argv.slice(2).map((argument) => {
  const [label, files] = argument.split('=');
  if (!label || !files)
    throw new Error('Usage: compare-playtests.mjs before=a.json,b.json after=…');
  return { label, files: files.split(',') };
});
if (groups.length === 0) throw new Error('At least one label=report group is required');

const HOUR = 3_600_000;
const median = (values) => {
  const sorted = [...values].sort((a, b) => a - b);
  return sorted.length === 0 ? null : sorted[Math.floor((sorted.length - 1) / 2)];
};
const sum = (values) => values.reduce((total, value) => total + value, 0);
const total = (resources) => sum(Object.values(resources));
const ships = (report, bot, keys) =>
  sum(
    report.metrics.stations
      .filter((station) => station.ownerAlias === bot.botAlias)
      .flatMap((station) => keys.map((key) => station.spacecraftByKey[key] ?? 0))
  );
const FIGHTERS = ['merlin', 'comet', 'javelin', 'sentinel', 'ares', 'nova', 'horus', 'reaper'];

const quality = (bot) => bot.decisionQuality;
const percent = (value) => (value === null ? '–' : `${(value * 100).toFixed(1)} %`);
const number = (value) => (value === null ? '–' : Math.round(value).toLocaleString('en'));
const hours = (value) => (value === null ? '–' : `${(value / HOUR).toFixed(1)} h`);

const rows = [
  ['Idle miner share', (bots) => percent(share(bots, 'idleMinerSamples', 'minerSamples'))],
  ['Solvable bottleneck, median', (b) => hours(median(pick(b, 'solvableBottleneckMs')))],
  ['Discarded share', (bots) => percent(discarded(bots))],
  ['Saving share', (bots) => percent(share(bots, 'savingDecisions', 'decisions'))],
  ['Delivered units, median', (bots) => number(median(bots.map(({ bot }) => delivered(bot))))],
  ['Miners, median', (bots) => number(median(count(bots, ['mole', 'titan'])))],
  ['Titans, total', (bots) => number(sum(count(bots, ['titan'])))],
  ['Warships, median', (bots) => number(median(count(bots, FIGHTERS)))],
  ['Influence, median', (b) => number(median(b.map(({ bot }) => bot.development.influence)))],
  ['Influence, lowest', (b) => number(Math.min(...b.map(({ bot }) => bot.development.influence)))],
  [
    'Research, median',
    (b) => number(median(b.map(({ bot }) => bot.development.completedResearch))),
  ],
  ['Stations, total', (bots) => number(sum(bots.map(({ bot }) => bot.expansion.stations)))],
  ['First colony, median', (bots) => hours(median(milestone(bots, 'firstColony')))],
  ['Expeditions', (bots) => number(sum(bots.map(({ bot }) => bot.expansion.expeditions)))],
  ['Attacks', (bots) => number(sum(pick(bots, 'raids')))],
  ['Profitable attacks', (bots) => percent(share(bots, 'profitableRaids', 'raids'))],
  ['Net raid value', (bots) => number(sum(pick(bots, 'raidNetValue')))],
  ['Repeat attacks within 24 h', (bots) => number(sum(pick(bots, 'repeatRaids')))],
  ['Reaction to attack', (bots) => hours(ratio(bots, 'attackReactionMs', 'attackReactions'))],
  ['Attacks answered', (bots) => percent(share(bots, 'attackReactions', 'attacksReceived'))],
  ['Eliminated', (bots) => number(bots.filter(({ bot }) => bot.eliminatedAt).length)],
  ['Deposits left, lowest', (b) => percent(lowest(pick(b, 'depositsLeftShare')))],
  ['Deposits left, median', (b) => percent(median(pick(b, 'depositsLeftShare').filter(isSet)))],
];

const isSet = (value) => value !== null;
const lowest = (values) => (values.some(isSet) ? Math.min(...values.filter(isSet)) : null);
const pick = (bots, key) => bots.map(({ bot }) => quality(bot)[key]);
const ratio = (bots, part, whole) =>
  sum(pick(bots, whole)) > 0 ? sum(pick(bots, part)) / sum(pick(bots, whole)) : null;
const share = ratio;
const delivered = (bot) => total(bot.economy.deliveredResources);
const discarded = (bots) => {
  const mined = sum(bots.map(({ bot }) => total(bot.economy.minedResources)));
  return mined > 0 ? sum(bots.map(({ bot }) => total(bot.economy.discardedResources))) / mined : 0;
};
const count = (bots, keys) => bots.map(({ report, bot }) => ships(report, bot, keys));
const milestone = (bots, key) =>
  bots.flatMap(({ bot }) =>
    bot.milestones[key] ? [Date.parse(bot.milestones[key]) - Date.parse(bot.joinedAt)] : []
  );

const loaded = await Promise.all(
  groups.map(async ({ label, files }) => {
    const reports = await Promise.all(
      files.map(async (file) => JSON.parse(await readFile(file, 'utf8')))
    );
    return {
      label,
      reports,
      bots: reports.flatMap((report) => report.metrics.bots.map((bot) => ({ report, bot }))),
    };
  })
);

const table = (title, lines) => {
  process.stdout.write(`\n## ${title}\n\n| | ${loaded.map(({ label }) => label).join(' | ')} |\n`);
  process.stdout.write(`| --- | ${loaded.map(() => '---').join(' | ')} |\n`);
  for (const [name, cells] of lines) process.stdout.write(`| ${name} | ${cells.join(' | ')} |\n`);
};

table('All bots', [
  ['Bots', loaded.map(({ bots }) => number(bots.length))],
  ...rows.map(([name, format]) => [name, loaded.map(({ bots }) => format(bots))]),
  [
    'Warnings',
    loaded.map(({ reports }) => {
      const codes = {};
      for (const { code } of reports.flatMap((report) => report.warnings)) {
        codes[code] = (codes[code] ?? 0) + 1;
      }
      return Object.entries(codes)
        .map(([code, amount]) => `${code} ${amount}`)
        .join(', ');
    }),
  ],
  [
    'Ticks per second',
    loaded.map(({ reports }) => number(median(reports.map((r) => r.operations.ticksPerSecond)))),
  ],
]);

const PROFILE_ROWS = new Set([
  'Miners, median',
  'Warships, median',
  'Research, median',
  'Influence, median',
  'Stations, total',
  'Expeditions',
  'Attacks',
]);
const profileIs = (profile) => [profile, ({ bot }) => bot.profile === profile];
// Reports from before the strengths have none; their column stays empty.
const strengthIs = (strength) => [
  strength,
  ({ report, bot }) =>
    report.population.some((m) => m.alias === bot.botAlias && m.strength === strength),
];
for (const [title, matches] of [
  ...['industrialist', 'pioneer', 'technocrat', 'warlord'].map(profileIs),
  ...['weak', 'even', 'strong'].map(strengthIs),
]) {
  const only = (bots) => bots.filter(matches);
  table(title, [
    ['Bots', loaded.map(({ bots }) => number(only(bots).length))],
    ...rows
      .filter(([name]) => PROFILE_ROWS.has(name))
      .map(([name, format]) => [name, loaded.map(({ bots }) => format(only(bots)))]),
  ]);
}
