import type {
  ApplicationNote,
  ApplicationTrackerDetail,
  InterviewInput,
  InterviewRound,
  NoteInput,
  Reminder,
  ReminderInput,
  TrackerRecoveryProposal,
  TrackerSyncIssueSummary,
} from "../../../tracker/child-types.js";
import type {
  ResumeDraftSummary,
} from "../../../resume/draft/types.js";
import type { ResumeLibraryEntry } from "../../../resume/library/types.js";
import type { ResumeFull } from "../../../resume/types.js";
import type {
  ApplicationCreateInput,
  ApplicationDeleteHandle,
  ApplicationListOptions,
  ApplicationListResult,
  ApplicationRecord,
  ApplicationReferenceOptions,
  ApplicationTombstone,
  ApplicationWriteProposal,
} from "../../../tracker/types.js";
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
import type { DesktopAgentEvent, DesktopApprovalRequest } from "./approvals.js";
import type { DesktopPlatform } from "./browser.js";
import type { BrowserDesktopApi } from "./browser-api.js";
import type {
  AgentPromptInput,
  ApprovalResolveInput,
  AttachmentRemoveInput,
  ConversationDetail,
  ConversationsDesktopApi,
  ChosenPicture,
  DesktopAttachment,
} from "./conversations.js";
import type {
  ApplicationTransitionRequest,
  ApplicationPrepareUpdateRequest,
  ApplicationUpdateRequest,
  LibraryArchiveInput,
  CloudResumePreview,
  ResumeDraftDetail,
  ResumeDraftEditInput, ResumeDraftFitInput, ResumeDraftLineSpacingInput,
  ResumeDraftExportPdfInput,
  ResumeDraftExportPdfResult,
  ResumeDraftRestoreInput,
  ResumeDraftSaveInput,
} from "./resume-library.js";
import type { AppUpdateState } from "./updates.js";
import type { AgentTaskDesktopApi } from "./agent-tasks.js";
import type { MailConnectionsDesktopApi } from "./mail-connections.js";
import type { MailboxesDesktopApi } from "./mailboxes.js";
import type { TrackerChildDesktopApi } from "./tracker-child-api.js";
import type { DeliveryResumeFilesDesktopApi } from "./delivery-resume-files.js";
import type { OnboardingDesktopApi } from "./onboarding.js";
import type { CalendarDesktopApi } from "./calendar.js";
import type { JobSearchDesktopApi } from "./job-search.js";
import type { DataRecoveryDesktopApi } from "./data-recovery.js";
import type { DataRestoreDesktopApi } from "./data-restore.js";
import type { LocalClearResultView, PrivacyDesktopApi } from "./privacy.js";
import type { AiProviderDesktopApi } from "./ai-provider.js";
import type { AnswersDesktopApi } from "./answers.js";
import type { FillPadDesktopApi } from "./fill-pad.js";
import type { MaterialApi } from "./material.js";
import type { OriginalFilesDesktopApi } from "./original-files.js";
import type { JobAssetsDesktopApi } from "./job-assets.js";
import type { ApplyDesktopApi } from "./apply.js";

export interface DesktopApi {
  platform: DesktopPlatform;
  shell: {
    openExternal(url: string): Promise<void>;
  };
  mailConnections: MailConnectionsDesktopApi;
  mailboxes: MailboxesDesktopApi;
  calendar: CalendarDesktopApi;
  jobSearch: JobSearchDesktopApi;
  onboarding: OnboardingDesktopApi;
  privacy: PrivacyDesktopApi;
  aiProvider: AiProviderDesktopApi;
  conversations: ConversationsDesktopApi;
  attachments: {
    list(conversationId: string): Promise<DesktopAttachment[]>;
    select(conversationId: string): Promise<DesktopAttachment | ChosenPicture | undefined>;
    selectFile(
      conversationId: string,
      file: File,
    ): Promise<DesktopAttachment | undefined>;
    remove(input: AttachmentRemoveInput): Promise<void>;
    /** The file of a sent message again; nothing when the app was restarted since. */
    restore(input: AttachmentRemoveInput): Promise<DesktopAttachment | undefined>;
    /** Whether an attached PDF or Word file is a posting; nothing for any other file. */
    resumeKind(input: AttachmentRemoveInput): Promise<"resume" | "job" | undefined>;
    keepOriginal(input: AttachmentRemoveInput): Promise<{ title: string }>;
  };
  resumeDrafts: {
    list(): Promise<ResumeDraftSummary[]>;
    get(artifactId: string): Promise<ResumeDraftDetail>;
    edit(input: ResumeDraftEditInput): Promise<ResumeDraftDetail>;
    setLineSpacing(input: ResumeDraftLineSpacingInput): Promise<ResumeDraftDetail>;
    fitToPage(input: ResumeDraftFitInput): Promise<ResumeDraftDetail>;
    restore(input: ResumeDraftRestoreInput): Promise<ResumeDraftDetail>;
    accept(artifactId: string): Promise<ResumeDraftDetail>;
    reject(artifactId: string): Promise<ResumeDraftDetail>;
    exportPdf(input: ResumeDraftExportPdfInput): Promise<ResumeDraftExportPdfResult>;
    save(input: ResumeDraftSaveInput): Promise<ResumeDraftDetail>;
  };
  updates: {
    getState(): Promise<AppUpdateState>;
    check(): Promise<void>;
    download(): Promise<void>;
    install(): Promise<void>;
    onStateChange(listener: (state: AppUpdateState) => void): () => void;
  };
  agent: {
    prompt(input: AgentPromptInput): Promise<ConversationDetail>;
    cancel(): Promise<void>;
    pendingApprovals(conversationId: string): Promise<DesktopApprovalRequest[]>;
    resolveApproval(input: ApprovalResolveInput): Promise<ConversationDetail>;
    onEvent(listener: (conversationId: string, event: DesktopAgentEvent) => void): () => void;
  };
  agentTasks: AgentTaskDesktopApi;
  library: {
    list(): Promise<ResumeLibraryEntry[]>;
    preview(resumeId: string): Promise<CloudResumePreview>;
    archive(input: LibraryArchiveInput): Promise<ResumeFull>;
  };
  deliveryResumeFiles: DeliveryResumeFilesDesktopApi;
  jobAssets: JobAssetsDesktopApi;
  apply: ApplyDesktopApi;
  experiences: {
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
  };
  profile: {
    get(): Promise<ProfileContactView>;
    prepareUpdate(changes: ProfileChangeSet): Promise<ProfileWriteProposal>;
    prepareReapply(changes: ProfileChangeSet): Promise<ProfileWriteProposal>;
    prepareAcceptServer(): Promise<ProfileWriteProposal>;
    executeProposal(proposalId: string): Promise<UserProfile>;
  };
  answers: AnswersDesktopApi;
  fillPad: FillPadDesktopApi;
  material: MaterialApi;
  originalFiles: OriginalFilesDesktopApi;
  applications: {
    list(options?: ApplicationListOptions): Promise<ApplicationListResult>;
    references(): Promise<ApplicationReferenceOptions>;
    get(applicationId: string): Promise<ApplicationRecord>;
    prepareCreate(input: ApplicationCreateInput): Promise<ApplicationWriteProposal>;
    prepareUpdate(input: ApplicationPrepareUpdateRequest): Promise<ApplicationWriteProposal>;
    prepareTransition(input: ApplicationTransitionRequest): Promise<{ id: string }>;
    prepareDelete(applicationId: string): Promise<ApplicationDeleteHandle>;
    executeProposal(
      proposalId: string,
    ): Promise<ApplicationRecord | ApplicationTombstone>;
    /** Takes back a delete made since the app was started. */
    restoreDeleted(applicationId: string): Promise<ApplicationRecord>;
    /** Asks where to write the exported table; null when the user gives up. */
    saveSheet(content: string): Promise<{ fileName: string } | null>;
  };
  tracker: {
    detail(applicationId: string): Promise<ApplicationTrackerDetail>;
    overview(): Promise<ApplicationTrackerDetail>;
    /** Interviews that get no automatic reminders. */
    mutedInterviews(): Promise<string[]>;
    muteInterview(input: { interviewId: string; muted: boolean }): Promise<void>;
    syncIssues(): Promise<TrackerSyncIssueSummary[]>;
    prepareRecovery(input: {
      entityType: TrackerSyncIssueSummary["entityType"];
      entityId: string;
      action: TrackerRecoveryProposal["action"];
    }): Promise<TrackerRecoveryProposal>;
    executeRecovery(proposalId: string): Promise<void>;
  };
  interviews: TrackerChildDesktopApi<InterviewRound, InterviewInput>;
  notes: TrackerChildDesktopApi<ApplicationNote, NoteInput>;
  reminders: TrackerChildDesktopApi<Reminder, ReminderInput>;
  window: {
    minimize(): Promise<void>;
    toggleMaximize(): Promise<void>;
    close(): Promise<void>;
    reportDraftSaveState(state: WindowDraftSaveState): Promise<void>;
    completeSaveBeforeClose(success: boolean): Promise<void>;
    onSaveBeforeClose(listener: () => void): () => void;
    /** Quitting was cancelled because this page holds unsaved edits; `quit` tries again. */
    onQuitBlocked(listener: () => void): () => void;
    quit(): Promise<void>;
    desktopPrefs(): Promise<DesktopShellPrefs>;
    setAlwaysOnTop(value: boolean): Promise<DesktopShellPrefs>;
    setCloseToTray(value: boolean): Promise<DesktopShellPrefs>;
    /** The language of the tray, native dialogs and notifications. */
    setLanguage(language: "zh-CN" | "en-US"): Promise<void>;
  };
  data: {
    /** After every local write, whoever made it: the page, the Agent or a background task. */
    onChanged(listener: () => void): () => void;
    clearLocal(): Promise<LocalClearResultView>;
    /** Sign-ins, cookies and cache of the in-app browser only. */
    clearBrowser(): Promise<LocalClearResultView["status"]>;
    restore: DataRestoreDesktopApi;
    recovery: DataRecoveryDesktopApi;
  };
  browser: BrowserDesktopApi;
}
export type WindowDraftSaveState = "idle" | "dirty" | "saving" | "saved" | "error";
export interface DesktopShellPrefs {
  alwaysOnTop: boolean;
  /** The X hides the window to the tray instead of quitting. Always so on macOS. */
  closeToTray: boolean;
}
