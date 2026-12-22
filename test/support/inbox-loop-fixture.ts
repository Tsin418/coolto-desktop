import { AgentHarnessServices } from "../../src/agent-task/agent-harness-services.js";
import {
  AgentHarnessStateRepository, MemoryAgentHarnessStatePersistence,
} from "../../src/agent-task/agent-harness-state-repository.js";
import type { AgentEvidenceStore, AgentEvidenceV1 } from "../../src/agent-task/evidence-types.js";
import { TaskLifecycleController } from "../../src/agent-task/task-lifecycle-controller.js";
import type { BrowserAgentController } from "../../src/browser/agent-control-types.js";
import { InboxSignalController } from "../../src/inbox-signals/inbox-signal-controller.js";
import type {
  InboxIncrementalAdapter, InboxMessagePayloadV1, MailConnection,
} from "../../src/inbox-signals/inbox-signal-types.js";

/** Same contract as ElectronAgentEvidenceStore: expired or purged evidence reads as undefined. */
export class MemoryEvidenceStore implements AgentEvidenceStore {
  readonly #values = new Map<string, AgentEvidenceV1>();
  #saved = 0;
  /** What a locked or busy evidence file does to `read`. */
  failReads = false;
  public constructor(private readonly ownerId: string) {}

  public async save(
    input: Omit<AgentEvidenceV1, "version" | "id" | "ownerId">,
  ): Promise<AgentEvidenceV1> {
    const value: AgentEvidenceV1 = {
      version: 1, id: `00000000-0000-7000-8000-${String(this.#saved++).padStart(12, "0")}`,
      ownerId: this.ownerId, ...structuredClone(input),
    };
    this.#values.set(value.id, value);
    return structuredClone(value);
  }
  public async read(id: string): Promise<AgentEvidenceV1 | undefined> {
    if (this.failReads) throw new Error("EBUSY: resource busy or locked");
    const value = this.#values.get(id);
    return value ? structuredClone(value) : undefined;
  }
  /** What the startup sweep does once `expiresAt` has passed. */
  public expireAll(): void { this.#values.clear(); }
  public async clearExpired(): Promise<number> { return 0; }
  public async clearAll(): Promise<void> { this.#values.clear(); }
}

export function mailMessage(id: string, extra: Partial<InboxMessagePayloadV1> = {}): InboxMessagePayloadV1 {
  return {
    version: 1, provider: "gmail", connectionId: "gmail-1", direction: "received",
    sourceMessageId: id, internetMessageId: null, sender: "hr@acme.example",
    subject: `Interview invitation ${id}`, receivedAt: "2026-12-01T10:00:00.000Z",
    bodyText: `Please pick a slot for interview ${id}.`, ...extra,
  };
}

export interface WebmailPage { url: string; text: string }

/** A running mail loop on one Gmail connection and on the webmail page `page` points at. */
export async function mailLoop(adapter?: InboxIncrementalAdapter, page?: WebmailPage) {
  const evidence = new MemoryEvidenceStore("owner");
  const harness = new AgentHarnessServices("owner",
    new AgentHarnessStateRepository("owner", new MemoryAgentHarnessStatePersistence()), evidence);
  const task = await harness.tasks.create("conversation", "Track recruiting mail");
  const now = Date.now();
  await harness.grants.create({
    ownerId: "owner", taskId: task.id, taskGoalHash: task.goalHash,
    allowedDomains: ["mail.163.com", "outlook.live.com", "mail.qq.com"], blockedDomains: [],
    allowedActions: ["browser.read", "mail.read", "mail.classify", "task.lifecycle"],
    jobCriteria: {}, assetPolicy: {}, answerPolicy: {},
    connectorPolicy: { browserWebmail: true, mailConnectionIds: ["gmail-1"] },
    submissionBudget: {}, unattended: true,
    validFrom: new Date(now - 1_000).toISOString(),
    expiresAt: new Date(now + 600_000).toISOString(),
    policyVersion: "be5", confirmedByUserAt: new Date(now).toISOString(),
  });
  const run = await harness.tasks.startRun({ taskId: task.id, wakeCause: "user" });
  const gmail: MailConnection = {
    id: "gmail-1", provider: "gmail", accountEmail: "me@example.com",
    accessToken: async () => "token",
  };
  const newController = () => new InboxSignalController("conversation", harness,
    { get: async () => gmail, list: async () => [gmail] }, adapter ? [adapter] : [],
    { getApplication: async (id) => ({ id }) },
    { snapshot: async () => ({
      tab: { id: "t", title: "mail", url: page?.url ?? "", isActive: true, isLoading: false,
        canGoBack: false, canGoForward: false },
      page: { url: page?.url ?? "", title: "mail", metaDescription: "", ogTitle: "", ogDescription: "",
        text: page?.text ?? "", textTruncated: false, formFields: [] },
      accessibility: [], accessibilityTruncated: false,
    }) } as unknown as BrowserAgentController,
    () => true);
  const lifecycle = new TaskLifecycleController("conversation", harness);
  return {
    harness, evidence, taskId: task.id, runId: run.id, controller: newController(), newController, lifecycle,
    wait: () => lifecycle.wait({
      reason: "timer", wakeAfter: new Date(Date.now() + 60_000).toISOString(), summary: "wait for mail",
    }),
  };
}

/** Replays one list of messages per poll, then empty pages. */
export function pagesAdapter(...pages: InboxMessagePayloadV1[][]): InboxIncrementalAdapter {
  let poll = 0;
  return {
    provider: "gmail",
    fetch: async () => ({ messages: pages[poll++] ?? [], cursor: String(100 + poll) }),
  };
}
