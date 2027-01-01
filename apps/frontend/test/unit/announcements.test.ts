import { expect, test } from 'vitest';
import type { Announcement } from '@orions-frontier/shared';
import { bannerOf, closedKey } from '../../src/features/announcements/banner';

const NOW = Date.parse('2027-01-01T20:00:00Z');
const entry = (id: string, body = '', minutes: number | null = 60): Announcement => ({
  id,
  title: `Headline ${id}`,
  body,
  createdAt: '2027-01-01T12:00:00.000Z',
  bannerUntil: minutes === null ? null : new Date(NOW + minutes * 60_000).toISOString(),
});
const news = entry('news', 'What changed');
const notice = entry('notice');

test('one banner at a time, notices before news', () => {
  expect(bannerOf([news, notice], [], NOW)).toBe(notice);
  expect(bannerOf([news, notice], [closedKey(notice)], NOW)).toBe(news);
  expect(bannerOf([news, notice], [closedKey(notice), closedKey(news)], NOW)).toBeNull();
});

test('a banner ends with its time, and some news never had one', () => {
  expect(bannerOf([entry('over', '', 0), entry('old', 'Text', null)], [], NOW)).toBeNull();
});

test('a changed headline shows a closed banner again', () => {
  const moved = { ...notice, title: 'Update at 21:00' };
  expect(bannerOf([moved], [closedKey(notice)], NOW)).toBe(moved);
});
