import { expect, test } from 'vitest';
import type { SlotMapResponse, SlotView } from '@orions-frontier/shared';
import { mapBounds, pickInitialSlot, sectorAt, sectorBounds } from '../../src/shared/lib/slot-map';

const slot = (id: string, state: SlotView['state']): SlotView => ({
  id,
  sectorX: 0,
  sectorY: 0,
  x: 0,
  y: 0,
  state,
  station: null,
});
const map = (slots: SlotView[], preselectedSlotId: string | null): SlotMapResponse => ({
  sectorSize: { width: 6000, height: 6000 },
  sectors: [
    { sectorX: 0, sectorY: 0 },
    { sectorX: 1, sectorY: -1 },
  ],
  slots,
  asteroids: [],
  preselectedSlotId,
});

test('the start view keeps the pilot’s free choice and falls back to the preselection', () => {
  const view = map([slot('near', 'free'), slot('far', 'free'), slot('taken', 'occupied')], 'near');
  expect(pickInitialSlot(view)).toBe('near');
  expect(pickInitialSlot(view, 'far')).toBe('far');
  // After a conflict the reloaded view shows the choice as taken: back to the preselection.
  expect(pickInitialSlot(view, 'taken')).toBe('near');
  expect(pickInitialSlot(map([], null), 'gone')).toBeNull();
});

test('sector bounds are centered on the sector coordinate and the map spans all sectors', () => {
  const size = { width: 6000, height: 6000 };
  expect(sectorBounds({ sectorX: 1, sectorY: -1 }, size)).toEqual({
    x: 3000,
    y: -9000,
    width: 6000,
    height: 6000,
  });
  expect(mapBounds(map([], null))).toEqual({ x: -3000, y: -9000, width: 12000, height: 12000 });
});

test('sectorAt finds the sector whose rectangle holds a point, edges round to the nearer one', () => {
  const size = { width: 6000, height: 6000 };
  const ring = [
    { sectorX: 1, sectorY: 0 },
    { sectorX: 0, sectorY: -1 },
  ];
  expect(sectorAt(ring, size, { x: 3100, y: 2900 })).toEqual({ sectorX: 1, sectorY: 0 });
  expect(sectorAt(ring, size, { x: 100, y: -3100 })).toEqual({ sectorX: 0, sectorY: -1 });
  expect(sectorAt(ring, size, { x: 100, y: 100 })).toBeNull();
});
