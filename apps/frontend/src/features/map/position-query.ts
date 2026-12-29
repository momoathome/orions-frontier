import { z } from 'zod';

const CoordinateSchema = z.string().min(1).pipe(z.coerce.number());
const PositionSchema = z.object({ x: CoordinateSchema, y: CoordinateSchema });

/** `?x=…&y=…`: where the map opens instead of at the own station. */
export const positionFromQuery = (search: string): { x: number; y: number } | null =>
  PositionSchema.safeParse(Object.fromEntries(new URLSearchParams(search))).data ?? null;
