import { randomUUID } from "node:crypto";
import { readFile, unlink, writeFile } from "node:fs/promises";

import { safeStorage } from "electron";

import { recordLocalDiagnostic } from "../../diagnostics/local-event-log.js";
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

/** Damaged files already reported this session, so a sidebar refresh does not repeat them. */
const reportedUnreadableFiles = new Set<string>();

function unreadableReason(error: unknown): string {
  if (error instanceof SyntaxError) return "invalid_json";
  const code = error && typeof error === "object" ? Reflect.get(error, "code") : undefined;
  if (typeof code === "string") return code;
  return error instanceof Error && /decrypt/iu.test(error.message) ? "decrypt_failed" : "invalid_record";
}

/**
 * Reads one file for the conversation list. A zero-length, zero-filled, truncated,
 * undecryptable or newer-format file must not hide every other conversation, so it is
 * skipped (and left on disk untouched) with a metadata-only diagnostic. When secure
 * storage itself is unavailable nothing can be read, so that error still surfaces.
 */
export async function readListedConversationFile(
  path: string,
  apiBaseUrl: string,
  ownerId: string,
): Promise<StoredConversation | undefined> {
  try {
    return await readConversationFile(path, apiBaseUrl, ownerId);
  } catch (error: unknown) {
    if (!safeStorage.isEncryptionAvailable()) throw error;
    if (!reportedUnreadableFiles.has(path)) {
      reportedUnreadableFiles.add(path);
      recordLocalDiagnostic({
        action: "app_start",
        phase: "failure",
        detail: { stage: "conversation_unreadable", reason: unreadableReason(error) },
      });
    }
    return undefined;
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
  try {
    // flush: fsync before the rename, so a power cut is far less likely to leave an empty file.
    await writeFile(temporary, encrypted, { mode: 0o600, flush: true });
    await renameWithRetry(temporary, destination);
  } catch (error: unknown) {
    // The temporary file holds the full conversation text; never leave it behind.
    await unlink(temporary).catch(() => undefined);
    throw error;
  }
}
