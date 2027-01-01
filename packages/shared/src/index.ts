export * from './achievements.js';
import { z } from 'zod';

export enum ErrorCode {
  // Auth
  UNAUTHORIZED = 'UNAUTHORIZED',
  FORBIDDEN = 'FORBIDDEN',
  INVALID_CREDENTIALS = 'INVALID_CREDENTIALS',

  // Validation
  VALIDATION_ERROR = 'VALIDATION_ERROR',
  INVALID_INPUT = 'INVALID_INPUT',
  RATE_LIMITED = 'RATE_LIMITED',

  // Resources
  NOT_FOUND = 'NOT_FOUND',
  ALREADY_EXISTS = 'ALREADY_EXISTS',

  // System
  INTERNAL_ERROR = 'INTERNAL_ERROR',
}

export class AppError extends Error {
  constructor(
    public readonly code: ErrorCode,
    message: string,
    public readonly details?: object
  ) {
    super(message);
    this.name = 'AppError';
    Object.setPrototypeOf(this, AppError.prototype);
  }

  toJSON() {
    return {
      code: this.code,
      message: this.message,
      details: this.details,
    };
  }
}

/** One issue of a request that failed validation. */
const ValidationIssueSchema = z.object({
  keyword: z.string(),
  instancePath: z.string().describe('JSON pointer to the invalid field, e.g. `/email`.'),
  schemaPath: z.string(),
  message: z.string(),
});
export type ValidationIssue = z.infer<typeof ValidationIssueSchema>;

/** Body of every 4xx and 5xx answer; the error handler is the only place that writes it. */
export const ErrorResponseSchema = z
  .object({
    error: z.object({
      code: z.enum(ErrorCode),
      message: z.string(),
      details: z
        .union([
          z.array(ValidationIssueSchema),
          z.object({ reason: z.string().describe('Machine-readable cause, e.g. `slot_taken`.') }),
        ])
        .optional(),
    }),
  })
  .meta({ id: 'ErrorResponse' });
export type ErrorResponse = z.infer<typeof ErrorResponseSchema>;

export * from './announcement.js';
export * from './feedback.js';
export * from './auth.js';
export * from './station.js';
export * from './station-spacecraft.js';
export * from './station-resource.js';
export * from './resource.js';
export * from './building.js';
export * from './defense.js';
export * from './asteroid.js';
export * from './asteroid-name.js';
export * from './mining-trip.js';
export * from './mining-income.js';
export * from './world.js';
export * from './world-mission.js';
export * from './combat.js';
export * from './research.js';
export * from './type-guards.js';
export * from './realtime.js';
export * from './logbook.js';
export * from './away-report.js';
export * from './alliance.js';
export * from './onboarding.js';
export * from './contracts.js';
export * from './messages.js';
export * from './transport.js';
export * from './client-error.js';
export * from './visit.js';
export * from './bot.js';
export * from './notifications.js';
export * from './game-data.js';
export * from './admin.js';
