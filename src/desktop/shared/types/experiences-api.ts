import type {
  ExperienceCreateInput,
  ExperienceDetail,
  ExperienceSearchOptions,
  ExperienceSearchResult,
  UserProfile,
} from "../../../api/types.js";
import type {
  ProfileChangeSet,
  ProfileContactView,
  ProfileWriteProposal,
} from "../../../profile/types.js";
import type {
  ExperienceExecutionResult,
  ExperienceHistoryPage,
  ExperienceHistoryRequest,
  ExperiencePrepareRevisionRestoreRequest,
  ExperiencePrepareUpdateRequest,
  ExperienceSyncIssueView,
  ExperienceWriteProposal,
} from "../../../experience/maintenance-types.js";

export interface ExperiencesDesktopApi {
  search(options?: ExperienceSearchOptions): Promise<ExperienceSearchResult>;
  get(experienceId: string): Promise<ExperienceDetail>;
  history(input: ExperienceHistoryRequest): Promise<ExperienceHistoryPage>;
  prepareCreate(input: ExperienceCreateInput): Promise<ExperienceWriteProposal>;
  prepareUpdate(input: ExperiencePrepareUpdateRequest): Promise<ExperienceWriteProposal>;
  prepareArchive(experienceId: string): Promise<ExperienceWriteProposal>;
  prepareRestore(experienceId: string): Promise<ExperienceWriteProposal>;
  prepareDelete(experienceId: string): Promise<ExperienceWriteProposal>;
  prepareRestoreRevision(
    input: ExperiencePrepareRevisionRestoreRequest,
  ): Promise<ExperienceWriteProposal>;
  syncIssue(experienceId: string): Promise<ExperienceSyncIssueView>;
  prepareAcceptServer(experienceId: string): Promise<ExperienceWriteProposal>;
  prepareReapply(experienceId: string): Promise<ExperienceWriteProposal>;
  prepareSaveAsNew(experienceId: string): Promise<ExperienceWriteProposal>;
  executeProposal(proposalId: string): Promise<ExperienceExecutionResult>;
}

export interface ProfileDesktopApi {
  get(): Promise<ProfileContactView>;
  prepareUpdate(changes: ProfileChangeSet): Promise<ProfileWriteProposal>;
  prepareReapply(changes: ProfileChangeSet): Promise<ProfileWriteProposal>;
  prepareAcceptServer(): Promise<ProfileWriteProposal>;
  executeProposal(proposalId: string): Promise<UserProfile>;
}
