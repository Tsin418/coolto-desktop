import { AgentHarnessServices } from "../../src/agent-task/agent-harness-services.js";
import {
  AgentHarnessStateRepository,
  MemoryAgentHarnessStatePersistence,
} from "../../src/agent-task/agent-harness-state-repository.js";
import type { BrowserAgentController } from "../../src/browser/agent-control-types.js";
import { ApplicationSubmissionService } from
  "../../src/desktop/main/agent-task/application-submission-service.js";
import type { ApplicationProposalService } from
  "../../src/desktop/main/application-library/application-proposal-service.js";
import type { SubmissionReceiptV1 } from "../../src/agent-task/submission-types.js";
import type { ApplicationCreateInput, ApplicationRecord } from "../../src/tracker/types.js";

/** An application form the user submits, and a tracker that knows its own duplicates. */
export async function createSubmissionFixture(options: {
  trackerWriteFailures?: number;
  trackerDelayMs?: number;
  duplicate?: boolean;
  qualityStatus?: "passed" | "needs_revision";
  /** A tracker record that already carries this submission. */
  linkedApplicationId?: string;
} = {}) {
  const ownerId = "owner";
  const repository = new AgentHarnessStateRepository(
    ownerId, new MemoryAgentHarnessStatePersistence(),
  );
  const harness = new AgentHarnessServices(ownerId, repository);
  const task = await harness.tasks.create("conversation", "Apply to role");
  const now = Date.now();
  await harness.grants.create({
    ownerId, taskId: task.id, taskGoalHash: task.goalHash,
    allowedDomains: ["jobs.example"], blockedDomains: [],
    allowedActions: ["browser.submit", "tracker.application.create", "task.lifecycle"],
    jobCriteria: {},
    assetPolicy: {
      resumeId: "resume-1", resumeTitle: "Resume",
      resumeContentHash: "a".repeat(64), submissionMode: "confirm_each",
    },
    answerPolicy: {}, submissionBudget: {},
    unattended: true, validFrom: new Date(now - 1000).toISOString(),
    expiresAt: new Date(now + 60_000).toISOString(), policyVersion: "test",
    confirmedByUserAt: new Date(now).toISOString(),
  });
  await harness.tasks.startRun({ taskId: task.id, wakeCause: "user" });
  const browser = {
    getActiveTab: () => ({
      id: "tab-1", title: "Apply", url: "https://jobs.example/apply",
      isActive: true, isLoading: false, canGoBack: false, canGoForward: false,
    }),
  } as unknown as BrowserAgentController;
  const applications: ApplicationRecord[] = [];
  let trackerWriteFailures = options.trackerWriteFailures ?? 0;
  let proposalSequence = 0;
  const createInputs: ApplicationCreateInput[] = [];
  const proposals = {
    prepareCreate: async (input: ApplicationCreateInput) => {
      proposalSequence += 1;
      createInputs.push(structuredClone(input));
      const matches = applications.filter((value) =>
        value.jdId === input.jdId && value.resumeId === input.resumeId);
      return {
        id: `proposal-${proposalSequence}`, kind: "create", applicationId: null,
        companyName: input.companyName, roleName: input.roleName,
        jd: { id: "jd-1", title: "Backend Engineer" },
        resume: { id: "resume-1", title: "Resume" },
        previousJd: null, previousResume: null,
        resumeContentHashSnapshot: "a".repeat(64),
        duplicate: matches.length || options.duplicate
          ? { count: matches.length || 1, latestStatus: "applied", latestAppliedAt: null }
          : null,
        preparedAt: new Date().toISOString(),
      } as const;
    },
    findExistingBySubmissionKey: async () => options.linkedApplicationId
      ? ({ id: options.linkedApplicationId } as ApplicationRecord) : undefined,
    execute: async (): Promise<ApplicationRecord> => {
      if (options.trackerDelayMs) {
        await new Promise((resolve) => setTimeout(resolve, options.trackerDelayMs));
      }
      if (trackerWriteFailures > 0) {
        trackerWriteFailures -= 1;
        throw new Error("Tracker 写入失败");
      }
      const record = {
        id: `application-${applications.length + 1}`, jdId: "jd-1", resumeId: "resume-1",
      } as ApplicationRecord;
      applications.push(record);
      return record;
    },
  } as unknown as ApplicationProposalService;
  const jds = {
    getJd: async () => ({
      id: "jd-1", title: "Backend Engineer", company: "Acme",
      targetRole: "Backend Engineer",
    }),
  } as never;
  const resumes = {
    getResume: async () => ({
      id: "resume-1", title: "Resume", contentHash: "a".repeat(64),
      qualityStatus: options.qualityStatus ?? "passed", status: "active",
    }),
  } as never;
  const uploads = { cleanupTask: async () => undefined } as never;
  const createService = (conversationId = "conversation") => new ApplicationSubmissionService(
    conversationId, harness, browser, jds, resumes, proposals, uploads,
  );
  const submissions = createService();

  /** The user accepts the card: from now on the submission waits for their word. */
  async function handOver() {
    const intent = await submissions.prepare(PREPARE_INPUT);
    await submissions.confirm(intent.id);
    const receipt = (await harness.submissions.list(task.id))[0]!;
    return { intent, receipt };
  }

  /** Older versions clicked submit themselves; with no receipt the app closed in between. */
  async function clickedByOlderVersion(status?: SubmissionReceiptV1["status"]) {
    const { id } = await submissions.prepare(PREPARE_INPUT);
    const running = await harness.tasks.get(task.id);
    const { grant } = await harness.grants.getActive(task.id);
    const token = await harness.ledger.issue({
      ownerId, taskId: task.id, runId: running.activeRunId!, toolName: "browser_submit",
      requestHash: `older-version-${id}`, grantHash: grant!.contentHash,
      targetOrigin: "https://jobs.example", tabId: "tab-1", observationHash: null,
      expiresAt: new Date(Date.now() + 30_000).toISOString(),
    });
    return repository.update((state) => {
      const intent = state.submissionIntents.find((value) => value.id === id)!;
      const at = new Date().toISOString();
      delete intent.submitBy;
      Object.assign(intent, { actionTokenId: token.id, confirmedByUserAt: at, startedAt: at });
      if (!status) return { intent, receipt: undefined };
      const receipt: SubmissionReceiptV1 = {
        version: 1, id: `receipt-${id}`, ownerId, taskId: task.id, runId: intent.runId,
        intentId: id, actionReceiptId: "action-receipt", jdId: intent.jdId, resumeId: intent.resumeId,
        resumeContentHash: intent.resumeContentHash, company: intent.company, role: intent.role,
        targetUrl: intent.targetUrl, siteApplicationId: null, status, applicationId: null,
        userConfirmedAt: null, createdAt: at,
      };
      state.submissionReceipts.push(receipt);
      intent.submissionReceiptId = receipt.id;
      return { intent, receipt };
    });
  }

  return {
    harness, repository, submissions, createService, handOver, clickedByOlderVersion,
    applications, proposals, createInputs, task, browser, jds, resumes,
    records: { listApplications: async () => ({ items: applications, nextCursor: null }) } as never,
  };
}

export const PREPARE_INPUT = {
  jdId: "jd-1", resumeId: "resume-1",
  targetUrl: "https://jobs.example/apply", submitFillId: "submit-1",
};
