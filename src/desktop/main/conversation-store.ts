import { randomUUID } from "node:crypto";
import { mkdir, readdir, rm } from "node:fs/promises";
import { join } from "node:path";

import type { AgentMessage } from "@earendil-works/pi-agent-core";
import { app } from "electron";

import type { ApprovalResultArtifact, ConversationDetail, ConversationRunTerminal, ConversationSearchHit, ConversationSummary, JdArtifactData, MessageAttachment } from "../shared/types.js";
import type { ResumeDraftArtifactReference } from "../../resume/draft/types.js";
import type { JdProposal } from "../../jd/types.js";
import { readUndecidedJobs } from "../../jd/undecided-jobs.js";
import type { ExperienceImportResultDetails } from "../../import/result-artifact.js";
import { readConversationFile, readListedConversationFile, serializeConversationChange, writeConversationFile } from "./conversation-file.js";
import { removeConversationFiles } from "./conversation-file-remove.js";
import { ConversationMatchReports } from "./conversation-artifact-reports.js";
import { applyExperienceImportResult, applyMessages, applyResumeArtifact, applySavedJd } from
  "./conversation-record-changes.js";
import {
  assertConversationId, conversationDetail, conversationSummary, type StoredConversation,
} from "./conversation-record.js";
import { ConversationSearch } from "./conversation-search.js";
import { isUnusedConversation } from "./conversation-tidy.js";
import { RENAMED_TITLE_LENGTH, UNTITLED_CONVERSATION, derivedTitle, singleLineTitle, truncateTitle } from "./conversation-title.js";
import { assertNoAmbiguousLegacyDirectory, scopedDirectories } from "../../privacy/local-scope.js";

export class ConversationStore {
  readonly #ownerId: string;
  readonly #apiBaseUrl: string;
  readonly #directory: string;
  readonly #legacyDirectory: string;
  readonly #search = new ConversationSearch();
  public readonly matchReports = new ConversationMatchReports((id, change) => this.#change(id, change));

  public constructor(apiBaseUrl: string, ownerId: string) {
    this.#apiBaseUrl = apiBaseUrl;
    this.#ownerId = ownerId;
    const paths = scopedDirectories(app.getPath("userData"), "conversations", apiBaseUrl, ownerId);
    this.#directory = paths.directory;
    this.#legacyDirectory = paths.legacyDirectory;
  }

  public async list(): Promise<ConversationSummary[]> {
    await this.#ensureDirectory();
    const filenames = await readdir(this.#directory);
    const records = await Promise.all(
      filenames
        .filter((filename) => filename.endsWith(".coolto"))
        .map((filename) => readListedConversationFile(join(this.#directory, filename), this.#apiBaseUrl, this.#ownerId)),
    );
    return records
      .filter((record): record is StoredConversation => record !== undefined)
      .sort((left, right) => right.updatedAt.localeCompare(left.updatedAt))
      .map(conversationSummary);
  }

  public search(query: string): Promise<ConversationSearchHit[]> {
    return this.#search.run(this.#directory, query, (path) => readListedConversationFile(path, this.#apiBaseUrl, this.#ownerId));
  }

  public async create(): Promise<ConversationDetail> {
    const now = new Date().toISOString();
    const conversation: StoredConversation = {
      version: 4,
      id: randomUUID(),
      ownerId: this.#ownerId,
      title: UNTITLED_CONVERSATION,
      createdAt: now,
      updatedAt: now,
      agentMessages: [],
      resumeArtifacts: [],
      experienceImportArtifacts: [],
    };
    await this.#write(conversation);
    return conversationDetail(conversation);
  }

  public async get(conversationId: string): Promise<ConversationDetail> {
    const record = await this.getRecord(conversationId);
    await this.matchReports.refresh(record);
    return conversationDetail(record);
  }

  public async loadMessages(conversationId: string): Promise<AgentMessage[]> {
    return structuredClone((await this.getRecord(conversationId)).agentMessages);
  }

  private async getRecord(conversationId: string): Promise<StoredConversation> {
    assertConversationId(conversationId);
    const record = await this.#readFile(this.#pathFor(conversationId));
    if (!record || record.ownerId !== this.#ownerId) {
      throw new Error("对话不存在或不属于当前用户");
    }
    return record;
  }

  public async saveMessages(
    conversationId: string,
    messages: AgentMessage[],
    pendingAttachments?: MessageAttachment[], attachTimestamp?: number,
    assistantCompletedAt?: { timestamp: number; completedAt: string },
    terminal?: ConversationRunTerminal,
  ): Promise<ConversationDetail> {
    return this.#serial(conversationId, async () => {
      const record = await this.getRecord(conversationId);
      applyMessages(record, messages, pendingAttachments, attachTimestamp);
      if (assistantCompletedAt) record.assistantTimings = { ...(record.assistantTimings ?? {}), [String(assistantCompletedAt.timestamp)]: assistantCompletedAt.completedAt };
      if (terminal) record.lastRun = structuredClone(terminal);
      await this.#write(record);
      return conversationDetail(record);
    });
  }

  /** Saves what the user just sent before its run starts, so no crash or failure loses it. */
  public async saveSentMessage(
    conversationId: string,
    messages: AgentMessage[],
    sent: { timestamp: number; attachments: MessageAttachment[] },
  ): Promise<void> {
    return this.#change(conversationId, (record) => {
      applyMessages(record, messages, sent.attachments, sent.timestamp);
      // The saved outcome describes the previous run, not this message.
      delete record.lastRun;
    });
  }

  public async addResumeArtifact(conversationId: string, artifact: ResumeDraftArtifactReference): Promise<ConversationDetail> {
    return conversationDetail(await this.#edit(conversationId, (record) => applyResumeArtifact(record, artifact)));
  }

  public async setActiveResumeArtifact(conversationId: string, artifactId: string | undefined): Promise<ConversationDetail> {
    return this.#serial(conversationId, async () => {
      const record = await this.getRecord(conversationId);
      if (record.activeResumeArtifactId === artifactId) {
        return conversationDetail(record);
      }
      if (artifactId) record.activeResumeArtifactId = artifactId;
      else delete record.activeResumeArtifactId;
      record.updatedAt = new Date().toISOString();
      await this.#write(record);
      return conversationDetail(record);
    });
  }

  public async addExperienceImportResult(conversationId: string, result: ExperienceImportResultDetails): Promise<ConversationDetail> {
    return conversationDetail(await this.#edit(conversationId, (record) => applyExperienceImportResult(record, result)));
  }

  public addSavedJd(conversationId: string, artifact: JdArtifactData): Promise<void> {
    return this.#change(conversationId, (record) => applySavedJd(record, artifact));
  }

  public async undecidedJobs(conversationId: string): Promise<JdProposal[]> {
    return readUndecidedJobs((await this.getRecord(conversationId)).undecidedJobs);
  }

  public saveUndecidedJobs(conversationId: string, jobs: JdProposal[]): Promise<void> {
    return this.#change(conversationId, (record) => { record.undecidedJobs = jobs; });
  }

  public addApprovalResult(conversationId: string, result: ApprovalResultArtifact): Promise<void> {
    return this.#change(conversationId, (record) => { (record.approvalResults ??= []).push(structuredClone(result)); });
  }

  public noteAcceptedCard(conversationId: string): Promise<void> {
    return this.#change(conversationId, (record) => { record.acceptedCardAt = new Date().toISOString(); });
  }

  /** A chat that has no name yet takes this one and keeps its place in the list. */
  public nameUntitled(conversationId: string, text: string): Promise<void> {
    return this.#change(conversationId, (record) => {
      if (record.title === UNTITLED_CONVERSATION) record.title = derivedTitle(singleLineTitle(text)) || UNTITLED_CONVERSATION;
    });
  }

  public async removeUnused(conversationId: string): Promise<void> {
    if (isUnusedConversation(await this.getRecord(conversationId))) await this.delete(conversationId);
  }

  public async rename(conversationId: string, title: string): Promise<ConversationSummary> {
    return this.#serial(conversationId, async () => {
      const record = await this.getRecord(conversationId);
      record.title = truncateTitle(title.trim(), RENAMED_TITLE_LENGTH) || UNTITLED_CONVERSATION;
      record.updatedAt = new Date().toISOString();
      await this.#write(record);
      return conversationSummary(record);
    });
  }

  public async saveRunTerminal(
    conversationId: string,
    terminal: ConversationRunTerminal,
  ): Promise<ConversationDetail> {
    return conversationDetail(await this.#edit(conversationId, (record) => {
      record.version = 4;
      record.lastRun = structuredClone(terminal);
      record.updatedAt = terminal.updatedAt;
    }));
  }

  public async delete(conversationId: string): Promise<void> {
    // #serial validates the id; no decrypt, so damaged files stay deletable (directory is owner-scoped).
    return this.#serial(conversationId, async () => {
      if (!(await removeConversationFiles(this.#directory, conversationId))) {
        throw new Error("对话不存在或不属于当前用户");
      }
      this.matchReports.forget(conversationId);
    });
  }

  public async clearAll(): Promise<void> {
    this.matchReports.forget(); this.#search.forget();
    await rm(this.#directory, { recursive: true, force: true, maxRetries: 5 });
  }

  #pathFor(conversationId: string): string {
    return join(this.#directory, `${conversationId}.coolto`);
  }

  #readFile(path: string): Promise<StoredConversation | undefined> {
    return readConversationFile(path, this.#apiBaseUrl, this.#ownerId);
  }

  async #write(record: StoredConversation): Promise<void> {
    await this.#ensureDirectory();
    await writeConversationFile(this.#pathFor(record.id), record, this.#apiBaseUrl, this.#ownerId);
  }

  async #change(conversationId: string, change: (record: StoredConversation) => void): Promise<void> {
    await this.#edit(conversationId, change);
  }

  #edit(conversationId: string, change: (record: StoredConversation) => void): Promise<StoredConversation> {
    return this.#serial(conversationId, async () => {
      const record = await this.getRecord(conversationId);
      change(record);
      await this.#write(record);
      return record;
    });
  }

  #serial<T>(conversationId: string, task: () => Promise<T>): Promise<T> {
    assertConversationId(conversationId);
    return serializeConversationChange(this.#pathFor(conversationId), task);
  }

  async #ensureDirectory(): Promise<void> {
    await assertNoAmbiguousLegacyDirectory(this.#legacyDirectory, this.#directory);
    await mkdir(this.#directory, { recursive: true, mode: 0o700 });
  }
}
