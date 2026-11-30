import { AppError, ErrorCode } from '@orions-frontier/shared';
import type { Tx } from '../../lib/db/index.js';
import { getStationResearchModifiers } from '../research/index.js';
import { payStationCosts } from './repositories/station-resources.js';

/** Charges the Hydrogenium of a warp the player asked for; refuses without research or fuel. */
export async function payRequestedWarp(tx: Tx, stationId: string, cost: number): Promise<void> {
  if (!(await getStationResearchModifiers(tx, stationId)).warpDrive) {
    throw new AppError(ErrorCode.VALIDATION_ERROR, 'Requires Warp Drive research');
  }
  const short = await payStationCosts(tx, stationId, { hydrogenium: cost });
  if (short) {
    throw new AppError(
      ErrorCode.VALIDATION_ERROR,
      `Not enough Hydrogenium to warp: need ${cost}, have ${short.have}`
    );
  }
}
