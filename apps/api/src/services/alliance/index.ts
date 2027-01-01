export {
  acceptRelation,
  acceptRequest,
  applyToAlliance,
  areAllied,
  createAlliance,
  createAlliancePost,
  deleteAlliancePost,
  deleteAllianceRequest,
  disbandAlliance,
  endRelation,
  getAlliance,
  getAllianceCoverageKey,
  getAllianceBoard,
  getAllianceMemberships,
  getAllianceTags,
  getMyAlliance,
  getSharingScope,
  invitePlayer,
  listAllianceMemberIds,
  listAllianceRelations,
  listAlliances,
  proposeRelation,
  removeDeletedPlayer,
  removeAllianceMember,
  setAllianceRole,
  touchAllianceCoverage,
  updateAllianceProfile,
} from './alliance.js';
export {
  addMemberAsOperator,
  removeMemberAsOperator,
  renameAllianceAsOperator,
} from './operator.js';

// Reads and writes other modules may use; the tables stay owned by this module.
export { findMembership } from './repositories/alliances.js';
