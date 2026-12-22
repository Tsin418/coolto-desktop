import type { ConversationSummary } from "../shared/types.js";
import type { StoredConversation } from "./conversation-record.js";
import { UNTITLED_CONVERSATION } from "./conversation-title.js";

export interface ConversationTidyStore {
  list(): Promise<ConversationSummary[]>;
  nameUntitled(conversationId: string, text: string): Promise<void>;
  removeUnused(conversationId: string): Promise<void>;
}

/** Nobody wrote, saved or attached anything here, and it has no name of its own. */
export function isUnusedConversation(record: StoredConversation): boolean {
  return record.title === UNTITLED_CONVERSATION && !record.activeResumeArtifactId && !record.lastRun &&
    [record.agentMessages, record.archivedMessages, record.resumeArtifacts, record.experienceImportArtifacts,
      record.matchReports, record.jdArtifacts, record.undecidedJobs, record.approvalResults,
      record.messageAttachments].every((held) => !held?.length);
}

/** An empty chat that can be used before another one is made. */
export function unusedConversation(listed: readonly ConversationSummary[]): ConversationSummary | undefined {
  return listed.find((item) =>
    item.title === UNTITLED_CONVERSATION && item.messageCount === 0 && !item.activeResumeArtifactId && !item.lastRun);
}

/**
 * When the app opens: the chat of a task is named after the task, and chats nobody ever
 * wrote in are removed. The newest chat stays, it is the one the user sees first.
 */
export async function tidyConversations(
  store: ConversationTidyStore,
  tasks: { list(): Promise<ReadonlyArray<{ conversationId: string; goal: string }>> },
): Promise<ConversationSummary[]> {
  const listed = await store.list();
  const untitled = listed.filter(({ title }) => title === UNTITLED_CONVERSATION);
  if (!untitled.length) return listed;
  let changed = false;
  try {
    // Without the tasks nobody knows which chat one of them still needs, so nothing is removed.
    const goals = new Map((await tasks.list()).map((task) => [task.conversationId, task.goal]));
    for (const { id } of untitled) {
      const goal = goals.get(id);
      if (goal) await store.nameUntitled(id, goal);
      else if (id !== listed[0]?.id) await store.removeUnused(id);
      else continue;
      changed = true;
    }
  } catch {
    // Tidying never keeps the user from their chats.
  }
  return changed ? store.list() : listed;
}
