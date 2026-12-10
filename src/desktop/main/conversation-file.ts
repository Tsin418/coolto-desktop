import { randomUUID } from "node:crypto";
import { readFile, writeFile } from "node:fs/promises";

import { localScopeDigest, requireScopedEnvelope } from "../../privacy/local-scope.js";
import { renameWithRetry } from "./atomic-rename.js";
import {
  decryptConversation, encryptConversation, isMissingConversationFile,
  isStoredConversation, type StoredConversation,
} from "./conversation-record.js";

const pendingChanges = new Map<string, Promise<void>>();

/**
 * 同一对话文件的读-改-写必须串行：Agent 回合结束保存消息、工具关联简历、用户重命名或删除
 * 可能同时发生，否则后写者会用旧快照覆盖前者，删除也可能被进行中的写入复活。
 */
export function serializeConversationChange<T>(path: string, task: () => Promise<T>): Promise<T> {
  const previous = pendingChanges.get(path) ?? Promise.resolve();
  const next = previous.then(task, task);
  const marker = next.then(() => undefined, () => undefined);
  pendingChanges.set(path, marker);
  return next.finally(() => {
    if (pendingChanges.get(path) === marker) pendingChanges.delete(path);
  });
}

export async function readConversationFile(
  path: string,
  apiBaseUrl: string,
  ownerId: string,
): Promise<StoredConversation | undefined> {
  try {
    const parsed = JSON.parse(decryptConversation(await readFile(path))) as unknown;
    const record = requireScopedEnvelope<StoredConversation>(parsed, apiBaseUrl, ownerId);
    if (!isStoredConversation(record)) throw new Error("本地对话格式无效");
    return record;
  } catch (error: unknown) {
    if (isMissingConversationFile(error)) return undefined;
    throw error;
  }
}

export async function writeConversationFile(
  destination: string,
  record: StoredConversation,
  apiBaseUrl: string,
  ownerId: string,
): Promise<void> {
  const temporary = `${destination}.${randomUUID()}.tmp`;
  const encrypted = encryptConversation(JSON.stringify({
    scopeDigest: localScopeDigest(apiBaseUrl, ownerId),
    ownerId,
    value: record,
  }));
  await writeFile(temporary, encrypted, { mode: 0o600 });
  await renameWithRetry(temporary, destination);
}
