import type { AgentTool } from "@earendil-works/pi-agent-core";
import type { ApprovalManager } from "../approvals/approval-manager.js";
import type { PreferenceProposalService } from "../desktop/main/preference/preference-proposal-service.js";
import { createPreparePreferenceChangeTool } from "./prepare-preference-change.js";

export interface PreferenceToolDependencies {
  preferenceProposals?: PreferenceProposalService;
  approvalManager?: ApprovalManager;
}

export function createPreferenceTools(
  dependencies: PreferenceToolDependencies,
): AgentTool[] {
  return dependencies.preferenceProposals && dependencies.approvalManager
    ? [createPreparePreferenceChangeTool(
        dependencies.preferenceProposals, dependencies.approvalManager,
      )]
    : [];
}
