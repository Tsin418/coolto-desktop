import { randomUUID } from "node:crypto";
import { mkdir, readdir, rm } from "node:fs/promises";
import { join } from "node:path";

import type { AgentMessage } from "@earendil-works/pi-agent-core";
import { app } from "electron";

import { sanitizeAgentMessagesForPersistence } from "../../agent/persistence-policy.js";
import type { ConversationDetail, ConversationRunTerminal, ConversationSummary, MessageAttachment } from "../shared/types.js";
import type { ResumeDraftArtifactReference } from "../../resume/draft/types.js";
import { mergeExperienceImportResult, type ExperienceImportResultDetails } from "../../import/result-artifact.js";
import { projectConversationMessages } from "./conversation-presentation.js";
import { mergeMessageAttachments } from "./conversation-attachments.js";
import { readConversationFile, readListedConversationFile, serializeConversationChange, writeConversationFile } from "./conversation-file.js";
import { removeConversationFiles } from "./conversation-file-remove.js";
import {
  UNTITLED_CONVERSATION, assertConversationId, conversationDetail, conversationSummary,
  deriveConversationTitle, type StoredConversation, withArtifactAnchor,
} from "./conversation-record.js";
import { assertNoAmbiguousLegacyDirectory, scopedDirectories } from "../../privacy/local-scope.js";

export class ConversationStore {
  readonly #ownerId: string;
  readonly #apiBaseUrl: string;
  readonly #directory: string;
  readonly #legacyDirectory: string;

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
    return conversationDetail(await this.getRecord(conversationId));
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
      record.version = 4;
      record.agentMessages = sanitizeAgentMessagesForPersistence(messages);
      record.messageAttachments = mergeMessageAttachments(record.messageAttachments ?? [], pendingAttachments ?? [], messages, attachTimestamp);
      if (assistantCompletedAt) record.assistantTimings = { ...(record.assistantTimings ?? {}), [String(assistantCompletedAt.timestamp)]: assistantCompletedAt.completedAt };
      if (terminal) record.lastRun = structuredClone(terminal);
      const visibleMessages = projectConversationMessages(record.agentMessages, record.messageAttachments, record.assistantTimings);
      record.resumeArtifacts = (record.resumeArtifacts ?? []).map((artifact) =>
        withArtifactAnchor(artifact, visibleMessages),
      );
      record.updatedAt = new Date().toISOString();
      if (record.title === UNTITLED_CONVERSATION) record.title = deriveConversationTitle(messages);
      await this.#write(record);
      return conversationDetail(record);
    });
  }

  public async addResumeArtifact(
    conversationId: string,
    artifact: ResumeDraftArtifactReference,
  ): Promise<ConversationDetail> {
    return this.#serial(conversationId, async () => {
      const record = await this.getRecord(conversationId);
      record.version = 4;
      const artifacts = record.resumeArtifacts ?? [];
      const existing = artifacts.findIndex(
        (candidate) => candidate.artifactId === artifact.artifactId,
      );
      if (existing >= 0) {
        const previous = artifacts[existing];
        artifacts[existing] = {
          ...structuredClone(artifact),
          ...(previous?.anchorMessageId
            ? { anchorMessageId: previous.anchorMessageId }
            : {}),
        };
      } else {
        artifacts.push(structuredClone(artifact));
      }
      record.resumeArtifacts = artifacts;
      record.activeResumeArtifactId = artifact.artifactId;
      record.updatedAt = new Date().toISOString();
      await this.#write(record);
      return conversationDetail(record);
    });
  }

  public async setActiveResumeArtifact(
    conversationId: string,
    artifactId: string | undefined,
  ): Promise<ConversationDetail> {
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

  public async addExperienceImportResult(
    conversationId: string,
    result: ExperienceImportResultDetails,
  ): Promise<ConversationDetail> {
    return this.#serial(conversationId, async () => {
      const record = await this.getRecord(conversationId);
      record.version = 4;
      const artifacts = record.experienceImportArtifacts ?? [];
      const index = artifacts.findIndex(
        (artifact) => artifact.proposalId === result.proposalId,
      );
      const merged = mergeExperienceImportResult(artifacts[index], result);
      if (index >= 0) artifacts[index] = merged;
      else artifacts.push(merged);
      record.experienceImportArtifacts = artifacts;
      record.updatedAt = new Date().toISOString();
      await this.#write(record);
      return conversationDetail(record);
    });
  }

  public async rename(
    conversationId: string,
    title: string,
  ): Promise<ConversationSummary> {
    return this.#serial(conversationId, async () => {
      const record = await this.getRecord(conversationId);
      record.title = title.trim().slice(0, 80) || UNTITLED_CONVERSATION;
      record.updatedAt = new Date().toISOString();
      await this.#write(record);
      return conversationSummary(record);
    });
  }

  public async saveRunTerminal(
    conversationId: string,
    terminal: ConversationRunTerminal,
  ): Promise<ConversationDetail> {
    return this.#serial(conversationId, async () => {
      const record = await this.getRecord(conversationId);
      record.version = 4;
      record.lastRun = structuredClone(terminal);
      record.updatedAt = terminal.updatedAt;
      await this.#write(record);
      return conversationDetail(record);
    });
  }

  public async delete(conversationId: string): Promise<void> {
    // #serial validates the id; no decrypt, so damaged files stay deletable (directory is owner-scoped).
    return this.#serial(conversationId, async () => {
      if (!(await removeConversationFiles(this.#directory, conversationId))) {
        throw new Error("对话不存在或不属于当前用户");
      }
    });
  }

  public async clearAll(): Promise<void> {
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

  #serial<T>(conversationId: string, task: () => Promise<T>): Promise<T> {
    assertConversationId(conversationId);
    return serializeConversationChange(this.#pathFor(conversationId), task);
  }

  async #ensureDirectory(): Promise<void> {
    await assertNoAmbiguousLegacyDirectory(this.#legacyDirectory, this.#directory);
    await mkdir(this.#directory, { recursive: true, mode: 0o700 });
  }
}
