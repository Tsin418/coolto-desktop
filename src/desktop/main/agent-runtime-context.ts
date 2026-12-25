import type { UserMessage } from "@earendil-works/pi-ai";
import type { CooltoAgent } from "../../agent/coolto-agent.js";
import type { TurnSignals } from "../../agent/tool-group-intent.js";
import type {
  CompactionDependencies,
  ProfilePreferenceCompactionAuthority,
} from "./context-compaction.js";
import { JdProposalStore } from "../../jd/proposal-store.js";
import { MatchReportStore } from "../../match/report-store.js";
import type { ResumeCompiler } from "../../resume/workspace/compiler-port.js";
import type { ResumePublicationGateway } from "../../resume/save/types.js";
import type { ResumeSourceSnapshotBuilder } from "../../resume/source-snapshot.js";
import type { ResumeCandidateLanguage, ResumeWorkspace } from "../../resume/workspace/types.js";
import { ResumeWorkspaceStore } from "../../resume/workspace/workspace-store.js";
import type { ApprovalManager } from "../../approvals/approval-manager.js";
import type { ResumeContactField } from "../../resume/contracts/profile-contact.js";
import type { ResumeExperienceSyncProposalPort } from "../../resume/material/experience-sync-port.js";
import type { PreferenceReaderV1, PreferenceResolutionV1 } from "../../preference/types.js";
import type { CurrentUserMessage } from "./user-draft-edit.js";
import type { ResumeDefaults } from "./profile-preference-context.js";
import type { PreferenceSuggestionStore } from "./agent-task/preference-suggestion-store.js";
import type { CapabilityStage } from "../../agent-task/capability-stage-types.js";
export interface ProfilePreferenceAuthority extends ProfilePreferenceCompactionAuthority {
  targetFingerprint: string | null;
  profileLocalVersion?: number;
  resumeDefaults?: ResumeDefaults;
  resolution: PreferenceResolutionV1;
}

export interface ConversationAgentContext {
  agent: CooltoAgent;
  sourceBuilder: ResumeSourceSnapshotBuilder;
  resumeReader: Pick<ResumePublicationGateway, "getResume">;
  workspaceStore: ResumeWorkspaceStore;
  resumeCompiler: ResumeCompiler;
  jdProposalStore: JdProposalStore;
  matchReportStore: MatchReportStore;
  /** Before every run: which tools the chat may use, and which of them a request describes. */
  scopeTools: (text?: string, signals?: TurnSignals) => Promise<void>;
  approvalManager: ApprovalManager;
  /** The write access that came with a click on "fill in this form". */
  fill?: { take(ticket: string | undefined, stop: AbortSignal): void; goOn(stop: AbortSignal): void; ended(stopped: boolean, ticket?: string, unasked?: boolean): void };
  experienceSyncProposals: ResumeExperienceSyncProposalPort;
  preferences: PreferenceReaderV1;
  preferenceSuggestions: PreferenceSuggestionStore;
  advanceTaskStage?: (to: CapabilityStage, reason: string) => Promise<void>;
  profilePreferenceAuthority?: ProfilePreferenceAuthority;
  refreshProfilePreferenceContext?: () => Promise<ProfilePreferenceAuthority>;
  artifactIdByCandidate: Map<string, string>;
  currentUserMessage: CurrentUserMessage;
  /** What the user sent for the active run; saved before the model sees it. */
  sentMessage?: UserMessage;
  /** The latest run has its answer and outcome on the disk; a quit has nothing to add to them. */
  outcomeSaved?: true;
  compaction?: CompactionDependencies;
  activeEdit?: {
    /** Only while the user has asked for a fuller page: the best usable version so far. */
    polish?: { best: ResumeWorkspace };
    artifactId: string;
    base: ResumeWorkspace;
    summary: string;
  };
  /** The draft of the last message could not be edited: its facts changed or contact data is missing. */
  blockedDraft?: {
    artifactId: string;
    changes?: string[];
    language?: ResumeCandidateLanguage;
    missingContact?: ResumeContactField[];
    jd?: { jdId: string; title: string };
  };
}
