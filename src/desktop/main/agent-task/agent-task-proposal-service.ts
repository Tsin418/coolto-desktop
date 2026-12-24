import { canonicalHash } from "../../../agent-task/canonical-hash.js";
import type { AgentHarnessServices } from "../../../agent-task/agent-harness-services.js";
import type { JsonValue } from "../../../agent-task/json-types.js";
import { createDefaultStagePolicy } from "../../../agent-task/stage-policy.js";
import { uuidV7 } from "../../../agent-task/uuid-v7.js";
import type {
  AgentTaskDelegationInput,
  AgentTaskProposalView,
} from "../../shared/types.js";
import { normalizeTaskInput } from "./agent-task-proposal-input.js";

interface StoredProposal {
  view: AgentTaskProposalView;
  executedTaskId: string | null;
  /** Opened for the task by a try that failed; the next one uses it instead of another empty chat. */
  newChatId?: string;
  /** The task got a chat of its own instead of the one with the card. */
  ownChat?: boolean;
  executing?: Promise<string> | undefined;
}

export class AgentTaskProposalService {
  readonly #proposals = new Map<string, StoredProposal>();
  #provisioning: Promise<unknown> = Promise.resolve();

  public constructor(
    private readonly services: AgentHarnessServices,
    /** Gives the chat of a new task the name of the task. */
    private readonly nameConversation: (conversationId: string, goal: string) => Promise<void> = async () => undefined,
    /** Opens an empty chat for a task whose chat already belongs to another one. */
    private readonly createConversation?: () => Promise<string>,
  ) {}

  public prepare(input: AgentTaskDelegationInput): AgentTaskProposalView {
    const normalized = normalizeTaskInput(input);
    const createdAt = new Date().toISOString();
    const view: AgentTaskProposalView = {
      id: uuidV7(),
      contentHash: canonicalHash(normalized as unknown as JsonValue),
      input: normalized,
      minimumMatch: 80,
      dailyApplicationLimit: null,
      mailSendAlwaysManual: true,
      appOpenOnly: true,
      rawObservationRetentionDays: 7,
      actionReceiptRetentionDays: 90,
      createdAt,
    };
    this.#proposals.set(view.id, { view: structuredClone(view), executedTaskId: null });
    return structuredClone(view);
  }

  public async execute(proposalId: string): Promise<string> {
    const stored = this.#proposals.get(proposalId);
    if (!stored) throw new Error("这个任务的设置已失效，请重新填写");
    if (stored.executedTaskId) return stored.executedTaskId;
    // A double click shares the first run instead of provisioning a second task and grant.
    stored.executing ??= this.#inTurn(() => this.#execute(stored))
      .finally(() => { stored.executing = undefined; });
    return stored.executing;
  }

  /** Whether the task of an accepted card runs in a chat of its own instead of the one with the card. */
  public hasOwnChat(proposalId: string): boolean {
    return this.#proposals.get(proposalId)?.ownChat === true;
  }

  /** Two cards accepted at once must not both find the same chat free. */
  #inTurn<T>(provision: () => Promise<T>): Promise<T> {
    const next = this.#provisioning.then(provision, provision);
    this.#provisioning = next.catch(() => undefined);
    return next;
  }

  /**
   * One chat per task: a run reads the whole chat and writes its results there, so two tasks in one
   * chat took over each other's messages. Starting a finished task over goes on in its own chat.
   * A task set up in a dialog names no chat: the one on screen is not its place.
   */
  async #conversationFor(input: AgentTaskDelegationInput): Promise<string> {
    if (!this.createConversation) {
      if (!input.conversationId) throw new Error("现在不能为任务新建对话，请稍后再试");
      return input.conversationId;
    }
    if (!input.conversationId) return this.createConversation();
    const taken = (await this.services.tasks.list()).some((task) =>
      task.conversationId === input.conversationId && !(task.terminalAt && task.goal === input.goal));
    return taken ? this.createConversation() : input.conversationId;
  }

  async #execute(stored: StoredProposal): Promise<string> {
    const view = stored.view;
    if (canonicalHash(view.input as unknown as JsonValue) !== view.contentHash) {
      throw new Error("这个任务的设置已失效，请重新填写");
    }
    // A card may be answered days later; its end was shown to the user, so it is not moved.
    if (Date.parse(view.input.expiresAt) <= Date.now()) throw new Error("任务的结束时间已经过了，请重新选择");
    const conversationId = stored.newChatId ?? await this.#conversationFor(view.input);
    if (conversationId !== view.input.conversationId) stored.newChatId = conversationId;
    const now = new Date().toISOString();
    const created = await this.services.tasks.provision({
      conversationId,
      goal: view.input.goal,
      grant: {
        allowedDomains: view.input.allowedDomains,
        blockedDomains: view.input.blockedDomains,
        allowedActions: view.input.allowedActions,
        stagePolicy: createDefaultStagePolicy(view.input.allowedActions),
        jobCriteria: view.input.jobCriteria,
        assetPolicy: view.input.assetPolicy,
        answerPolicy: view.input.answerPolicy,
        connectorPolicy: view.input.connectorPolicy ?? {},
        submissionBudget: { minimumMatch: 80, dailyLimit: null },
        unattended: view.input.unattended,
        validFrom: now,
        expiresAt: view.input.expiresAt,
        policyVersion: "browser-enhance-be2-v1",
      },
      confirmedByUserAt: now,
    });
    stored.executedTaskId = created.task.id;
    stored.ownChat = conversationId !== view.input.conversationId;
    await this.nameConversation(conversationId, view.input.goal).catch(() => undefined);
    return created.task.id;
  }
}
