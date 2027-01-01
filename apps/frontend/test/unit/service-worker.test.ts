import { readFileSync } from 'node:fs';
import { runInNewContext } from 'node:vm';
import { expect, test } from 'vitest';
import type { PushPayload } from '@orions-frontier/shared';
import { targetFromQuery } from '../../src/features/notifications/target';

type Handler = (event: object) => void;
interface Page {
  /** What the page answers to a sound; null while it sleeps. */
  plays: boolean | null;
  focused?: boolean;
  url?: string;
}

/** Runs the real public/sw.js with the given open pages. */
function worker(pages: Page[]) {
  const shown: { title: string; body: string; silent: boolean }[] = [];
  const asked: number[] = [];
  const opened: string[] = [];
  const messages: { type: string }[] = [];
  const handlers = new Map<string, Handler>();
  const clients = pages.map(({ plays, focused = false, url = 'https://game.test/map' }, index) => ({
    url,
    focused,
    visibilityState: focused ? 'visible' : 'hidden',
    focus: async () => undefined,
    postMessage: (message: { type: string }, ports: MessagePort[] = []) => {
      messages.push(message);
      if (message.type !== 'sound') return;
      asked.push(index);
      if (plays !== null) ports[0]?.postMessage(plays);
    },
  }));
  runInNewContext(readFileSync('public/sw.js', 'utf8'), {
    self: {
      addEventListener: (name: string, handler: Handler) => handlers.set(name, handler),
      clients: {
        matchAll: async () => clients,
        openWindow: async (url: string) => opened.push(url),
      },
      registration: {
        showNotification: async (title: string, options: { body: string; silent: boolean }) =>
          shown.push({ title, body: options.body, silent: options.silent }),
      },
    },
    URL,
    URLSearchParams,
    MessageChannel,
    setTimeout,
    clearTimeout,
  });
  const fire = async (name: string, event: object) => {
    let work: Promise<void> | undefined;
    handlers.get(name)?.({ ...event, waitUntil: (promise: Promise<void>) => (work = promise) });
    await work;
  };
  const push = (payload: Partial<PushPayload> = {}) =>
    fire('push', {
      data: {
        json: () => ({ kind: 'attack', title: 'Attack', body: 'Lands', tag: 'a', ...payload }),
      },
    });
  const click = (data: object | null) =>
    fire('notificationclick', { notification: { data, close: () => undefined } });
  return { shown, asked, opened, messages, push, click };
}

test('without a game tab the system makes the sound', async () => {
  const sw = worker([{ plays: true, url: 'https://game.test/login' }]);
  await sw.push();
  expect(sw.shown).toEqual([{ title: 'Attack', body: 'Lands', silent: false }]);
  expect(sw.asked).toEqual([]);
});

test('a quiet notification replaces an alarm without a sound', async () => {
  const sw = worker([{ plays: true }]);
  await sw.push({ quiet: true });
  expect(sw.shown).toMatchObject([{ silent: true }]);
  expect(sw.asked).toEqual([]);
});

test('a background tab plays the sound, and only one of several', async () => {
  const sw = worker([{ plays: true }, { plays: true }]);
  await sw.push();
  expect(sw.shown).toMatchObject([{ silent: true }]);
  expect(sw.asked).toEqual([0]);
});

test('a sleeping or silenced tab leaves the sound to the next tab or the system', async () => {
  const next = worker([{ plays: null }, { plays: true }]);
  await next.push();
  expect(next.asked).toEqual([0, 1]);
  expect(next.shown).toMatchObject([{ silent: true }]);
  const none = worker([{ plays: null }, { plays: false }]);
  await none.push();
  expect(none.shown).toMatchObject([{ silent: false }]);
});

test('the game in the foreground only sounds, but still shows a test', async () => {
  const sw = worker([{ plays: true }, { plays: true, focused: true }]);
  await sw.push();
  expect(sw.asked).toEqual([1]);
  expect(sw.shown).toEqual([]);
  await sw.push({ kind: 'test' });
  expect(sw.shown).toHaveLength(1);
});

test('a click goes to the open game or starts it at the right place', async () => {
  const target = { view: 'station', id: 'abc' };
  const open = worker([{ plays: true }]);
  await open.click(target);
  expect(open.messages).toEqual([{ type: 'open', target }]);
  expect(open.opened).toEqual([]);
  const closed = worker([]);
  await closed.click(target);
  expect(closed.opened).toEqual(['/map?view=station&id=abc']);
  expect(targetFromQuery('?view=station&id=abc')).toEqual(target);
  expect(targetFromQuery('?view=elsewhere')).toBeNull();
});
