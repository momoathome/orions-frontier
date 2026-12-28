// travel.ts — Utilities for time-based spacecraft travel calculations.
//
// All spacecraft travel in real time. Travel time is derived from:
//   travelHours = euclideanDistance(from, to) / (speed × TRAVEL_SPEED_FACTOR)
//
// The arrivesAt timestamp is stored on the spacecraft_trip record.
// The client interpolates the map position between its polls; the server does it for foreign
// contacts (`interpolateWorldPosition`), which only show inside scanner coverage.

import { WORLD_CONFIG } from './world-config.js';

export interface Coordinate {
  x: number;
  y: number;
}

/** Euclidean distance between two world-space coordinates. */
export function calcDistance(from: Coordinate, to: Coordinate): number {
  return Math.hypot(to.x - from.x, to.y - from.y);
}

/** Travel duration in real-time hours. */
export function calcTravelHours(distance: number, speed: number): number {
  if (!Number.isFinite(distance) || distance < 0) {
    throw new RangeError('distance must be a finite number greater than or equal to 0');
  }
  if (!Number.isFinite(speed) || speed <= 0) {
    throw new RangeError('speed must be a finite number greater than 0');
  }
  return distance / (speed * WORLD_CONFIG.TRAVEL_SPEED_FACTOR);
}

/**
 * Calculate the arrival timestamp for a spacecraft trip.
 * @param departedAt  Departure time
 * @param distance    Euclidean distance in world units
 * @param speed       Spacecraft speed from the game config
 * @returns           Arrival Date
 */
export function calcArrivesAt(departedAt: Date, distance: number, speed: number): Date {
  const travelHours = calcTravelHours(distance, speed);
  const travelMs = travelHours * 3_600_000;
  return new Date(departedAt.getTime() + travelMs);
}

export interface TimedPath {
  fromX: number;
  fromY: number;
  toX: number;
  toY: number;
  departedAt: Date;
  arrivesAt: Date;
}

export function interpolateWorldPosition(path: TimedPath, now: Date) {
  const durationMs = path.arrivesAt.getTime() - path.departedAt.getTime();
  const progress =
    now < path.departedAt
      ? 0
      : durationMs <= 0
        ? 1
        : Math.max(0, Math.min(1, (now.getTime() - path.departedAt.getTime()) / durationMs));
  const moving = now >= path.departedAt && now < path.arrivesAt && durationMs > 0;
  return {
    x: path.fromX + (path.toX - path.fromX) * progress,
    y: path.fromY + (path.toY - path.fromY) * progress,
    velocityX: moving ? ((path.toX - path.fromX) / durationMs) * 1_000 : 0,
    velocityY: moving ? ((path.toY - path.fromY) / durationMs) * 1_000 : 0,
  };
}
