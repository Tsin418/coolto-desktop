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
import type { ApplicationCreateInput, ApplicationRecord } from "../../src/tracker/types.js";

export interface SubmissionPage { url: string; text: string }

/**
 * Managed-apply fixture whose fake page evaluates wait conditions against a
 * page state (like browser-agent-wait.ts), and whose fake Tracker reports a
 * duplicate only when an Application for the JD/Resume really exists.
 */
export async function createSubmissionFixture(options: {
  trackerWriteFailures?: number;
  page?: SubmissionPage & { afterClick?: SubmissionPage };
  waitFails?: boolean;
  trackerDelayMs?: number;
  /** False on every real site: the host never clicks submit there. */
  hostMaySubmit?: boolean;
} = {}) {
  const ownerId = "owner";
  const harness = new AgentHarnessServices(
    ownerId,
    new AgentHarnessStateRepository(ownerId, new MemoryAgentHarnessStatePersistence()),
  );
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
  const page = options.page ?? {
    url: "https://jobs.example/apply", text: "Apply",
    afterClick: { url: "https://jobs.example/apply/done", text: "Application received" },
  };
  const state = { url: page.url, text: page.text };
  const submitCalls: string[] = [];
  const waitRequests: Array<{ kind: string; value?: string }> = [];
  const browser = {
    getActiveTab: () => ({
      id: "tab-1", title: "Apply", url: state.url,
      isActive: true, isLoading: false, canGoBack: false, canGoForward: false,
    }),
    submitElement: async (fillId: string) => {
      submitCalls.push(fillId);
      if (page.afterClick) Object.assign(state, page.afterClick);
    },
    waitFor: async (request: { kind: string; value?: string }) => {
      waitRequests.push({ ...request });
      if (options.waitFails) throw new Error("timeout");
      const value = request.value ?? "";
      const matched = request.kind === "url" ? state.url.includes(value)
        : request.kind === "text" ? state.text.includes(value) : false;
      if (!matched) throw new Error("等待浏览器条件超时");
      return { condition: request.kind, elapsedMs: 0, tab: { id: "tab-1" } } as never;
    },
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
        duplicate: matches.length
          ? { count: matches.length, latestStatus: "applied", latestAppliedAt: null }
          : null,
        preparedAt: new Date().toISOString(),
      } as const;
    },
    findExistingBySubmissionKey: async () => undefined,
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
      qualityStatus: "passed", status: "active",
    }),
  } as never;
  const uploads = { cleanupTask: async () => undefined } as never;
  const createService = () => new ApplicationSubmissionService(
    "conversation", harness, browser, jds, resumes, proposals, uploads,
    { canSubmit: () => options.hostMaySubmit ?? true },
  );
  return {
    harness, submissions: createService(), createService,
    submitCalls, waitRequests, applications, state, proposals, createInputs, task, browser, jds, resumes,
    records: { listApplications: async () => ({ items: applications, nextCursor: null }) } as never,
  };
}

export const PREPARE_INPUT = {
  jdId: "jd-1", resumeId: "resume-1",
  targetUrl: "https://jobs.example/apply", submitFillId: "submit-1",
};
