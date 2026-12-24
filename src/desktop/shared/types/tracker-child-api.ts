import type {
  TrackerChildProposal,
  TrackerChildTombstone,
} from "../../../tracker/child-types.js";

export interface TrackerChildDesktopApi<T, I> {
  /** `advance` belongs to an interview: the application moves on to 面试 in the same save. */
  prepareCreate(input: { applicationId: string; value: I; advance?: true }): Promise<TrackerChildProposal>;
  prepareUpdate(input: { id: string; value: I }): Promise<TrackerChildProposal>;
  prepareDelete(id: string): Promise<TrackerChildProposal>;
  executeProposal(proposalId: string): Promise<T | TrackerChildTombstone>;
}
