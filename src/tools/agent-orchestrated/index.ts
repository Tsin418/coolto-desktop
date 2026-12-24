import type { AgentTool } from "@earendil-works/pi-agent-core";

import type { ApprovalManager } from "../../approvals/approval-manager.js";
import type { ResumeExperienceSyncProposalPort } from "../../resume/material/experience-sync-port.js";
import type { ResumeSourceSnapshotBuilder } from "../../resume/source-snapshot.js";
import type { ResumeCompiler } from "../../resume/workspace/compiler-port.js";
import type { UserDraftEdit } from "../../resume/workspace/user-directed-edit.js";
import type { ResumePublicationGateway } from "../../resume/save/types.js";
import { ResumeWorkspaceStore } from "../../resume/workspace/workspace-store.js";
import { createApplyResumeContentTool } from "./apply-content.js";
import { markFinishedDraft } from "./delivery-mark.js";
import { createAssessResumeEvidenceTool } from "./assess-evidence.js";
import { createAddResumeMaterialTool } from "./add-material.js";
import { createDeclineResumeMaterialTool } from "./decline-material.js";
import { createResumeWorkspaceTool } from "./create-workspace.js";
import { createGetResumeWorkspaceTool } from "./get-workspace.js";
import { createPrepareExperienceSyncTool } from "./prepare-experience-sync.js";
import { createPauseResumeForMaterialTool } from "./pause-for-material.js";
import { createConfirmNoResumeMaterialTool } from "./confirm-no-material.js";
import type { ResumeReuseDraftSource } from
  "../../resume/reuse/local-draft-source.js";
import type { ResumeProfilePreferenceBinding } from "../../resume/workspace/profile-preference-binding.js";

export interface AgentOrchestratedDependencies {
  snapshotBuilder: ResumeSourceSnapshotBuilder;
  compiler: ResumeCompiler;
  store: ResumeWorkspaceStore;
  resumeReader?: ResumePublicationGateway;
  resumeDraftReader?: ResumeReuseDraftSource;
  currentUserMessageTimestamp?: () => number | undefined;
  /** What the user really typed this turn; facts are checked against it. */
  currentUserMessageText?: () => string | undefined;
  /** Lets the user's own text change through while the page is still being filled. */
  userDraftEdit?: UserDraftEdit;
  approvalManager?: ApprovalManager;
  experienceSyncProposals?: ResumeExperienceSyncProposalPort;
  profilePreferenceContext?: () => Promise<ResumeProfilePreferenceBinding>;
}

/**
 * Minimal resume-generation surface. The agent selects sources and authors
 * complete item batches; the host locks data, validates structure/evidence,
 * and returns real layout measurements.
 */
export function createAgentOrchestratedTools(
  dependencies: AgentOrchestratedDependencies,
): AgentTool[] {
  const { store, userDraftEdit } = dependencies;
  return [
    markFinishedDraft(createResumeWorkspaceTool(
      dependencies.snapshotBuilder,
      dependencies.compiler,
      dependencies.store,
      dependencies.resumeReader,
      dependencies.resumeDraftReader,
      dependencies.profilePreferenceContext,
    ), store),
    createGetResumeWorkspaceTool(
      dependencies.store, dependencies.currentUserMessageTimestamp, dependencies.userDraftEdit,
    ),
    createAssessResumeEvidenceTool(dependencies.store),
    createPauseResumeForMaterialTool(dependencies.store),
    markFinishedDraft(createConfirmNoResumeMaterialTool(
      dependencies.store,
      dependencies.currentUserMessageTimestamp ?? (() => undefined),
      dependencies.compiler,
    ), store),
    markFinishedDraft(createApplyResumeContentTool(
      dependencies.compiler,
      dependencies.store,
      dependencies.approvalManager,
      userDraftEdit,
    ), store, userDraftEdit),
    createAddResumeMaterialTool(
      dependencies.store,
      dependencies.currentUserMessageTimestamp ?? (() => undefined),
      dependencies.currentUserMessageText,
      dependencies.approvalManager && dependencies.experienceSyncProposals
        ? {
            approvals: dependencies.approvalManager,
            proposals: dependencies.experienceSyncProposals,
          }
        : undefined,
    ),
    createDeclineResumeMaterialTool(
      dependencies.store,
      dependencies.currentUserMessageTimestamp ?? (() => undefined),
    ),
    ...(dependencies.approvalManager && dependencies.experienceSyncProposals
      ? [
          createPrepareExperienceSyncTool(
            dependencies.store,
            dependencies.experienceSyncProposals,
            dependencies.approvalManager,
          ),
        ]
      : []),
  ];
}
