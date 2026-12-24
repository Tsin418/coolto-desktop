import type { AgentTool } from "@earendil-works/pi-agent-core";

import type { ApprovalManager } from "../approvals/approval-manager.js";
import type { InboxApplicationCandidateReader } from
  "../inbox-signals/inbox-application-candidate-reader.js";
import type { InboxSignalController } from
  "../inbox-signals/inbox-signal-controller.js";
import type { InboxSignalApplicationService } from
  "../desktop/main/agent-task/inbox-signal-application-service.js";
import type { InboxSignalInterviewService } from
  "../desktop/main/agent-task/inbox-signal-interview-service.js";
import type { MailTrackerUpdateService } from
  "../desktop/main/mail-connections/mail-tracker-update-service.js";
import { createPrepareInboxApplicationTool } from "./inbox-action-tools.js";
import { createPrepareInboxInterviewTool } from "./inbox-interview-tools.js";
import { createInboxSignalTools } from "./inbox-signal-tools.js";
import { createMailTrackerTools } from "./mail-tracker-tools.js";
import { createTrackerNoteTool } from "./tracker-note-tool.js";
import { createTrackerReminderTool } from "./tracker-reminder-tool.js";
import type { TrackerChatRecords } from "../desktop/main/mail-connections/tracker-chat-records.js";

export interface InboxToolRegistryDependencies {
  approvalManager?: ApprovalManager;
  inboxSignals?: InboxSignalController;
  inboxApplicationCandidates?: InboxApplicationCandidateReader;
  inboxApplicationProposals?: InboxSignalApplicationService;
  inboxInterviewProposals?: InboxSignalInterviewService;
  mailTrackerUpdates?: MailTrackerUpdateService;
  trackerRecords?: TrackerChatRecords | undefined;
}

export function createInboxTools(
  dependencies: InboxToolRegistryDependencies,
): AgentTool[] {
  const tools: AgentTool[] = [];
  if (dependencies.inboxSignals && dependencies.inboxApplicationCandidates) {
    tools.push(...createInboxSignalTools(
      dependencies.inboxSignals,
      dependencies.inboxApplicationCandidates,
    ));
  }
  if (dependencies.inboxApplicationProposals && dependencies.approvalManager) {
    tools.push(createPrepareInboxApplicationTool({
      proposals: dependencies.inboxApplicationProposals,
      approvals: dependencies.approvalManager,
    }));
  }
  if (dependencies.inboxInterviewProposals && dependencies.approvalManager) {
    tools.push(createPrepareInboxInterviewTool({
      proposals: dependencies.inboxInterviewProposals,
      approvals: dependencies.approvalManager,
    }));
  }
  if (dependencies.mailTrackerUpdates && dependencies.approvalManager) {
    tools.push(...createMailTrackerTools({
      updates: dependencies.mailTrackerUpdates, approvals: dependencies.approvalManager,
    }));
  }
  if (dependencies.trackerRecords && dependencies.approvalManager) {
    tools.push(createTrackerReminderTool(dependencies.trackerRecords, dependencies.approvalManager),
      createTrackerNoteTool(dependencies.trackerRecords, dependencies.approvalManager));
  }
  return tools;
}
