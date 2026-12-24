export { listWorldWrecks, unlockSectorForDev } from './admin-wrecks.js';
export {
  getUserRevealedAsteroidIds,
  isAsteroidKnown,
  isAsteroidScanned,
  isPointVisible,
  scannerChunkBounds,
  type ChunkRange,
  type ScannerCoverage,
  type VisibilityProjectionStats,
  visibleChunkBounds,
} from './scanner-visibility.js';
export {
  debrisSize,
  ensureSector,
  getSlotMap,
  insertDebrisAsteroid,
  insertGeneratedAsteroids,
  insertStarterPocket,
  listSlotViews,
  openSectorNearCenter,
} from './sector.js';

// Reads and writes other modules may use; the tables stay owned by this module.
export {
  addAssignmentRecallRequest,
  deleteAsteroid,
  deleteAsteroidAssignment,
  deleteStationAssignments,
  findAssignmentRouteForUpdate,
  findAsteroidForUpdate,
  findVisibleAsteroid,
  hasAsteroidAssignments,
  insertAsteroidAssignment,
  listAsteroidAssignmentsByStations,
  listAsteroidAssignmentsWithOwner,
  listAsteroidPositionsInSector,
  listAsteroidSummariesInChunks,
  listAsteroidsWithResourceInChunks,
  listAsteroidVeins,
  listAsteroidVeinsForUpdate,
  listAsteroidVeinsInChunks,
  listStationAssignmentsWithAsteroid,
  sumAsteroidRemainingAmount,
  updateAsteroidAssignment,
  updateAsteroidVeinRemaining,
} from './repositories/asteroids.js';
export {
  findSectorByCoordinates,
  isUnknownFrontierCoordinate,
  listFrontierCoordinates,
  listNearestSectors,
  listSectorCoordinates,
  listSectorsWithFeatures,
} from './repositories/sectors.js';
export {
  assignSpawnSlot,
  findFreeSpawnSlotForUpdate,
  findSpawnSlot,
  listFreeSpawnSlots,
  releaseSpawnSlots,
} from './repositories/spawn-slots.js';
