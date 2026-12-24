import { join } from "node:path";

import { app, safeStorage } from "electron";

import { localScopeKey, requireScopedEnvelope, scopedEnvelope } from "../../../privacy/local-scope.js";
import { ApplyDraftStore } from "./apply-draft-store.js";

export const APPLY_DRAFTS_ROOT = "apply-drafts";

export function createElectronApplyDrafts(apiBaseUrl: string, ownerId: string): ApplyDraftStore {
  const path = join(app.getPath("userData"), APPLY_DRAFTS_ROOT, localScopeKey(apiBaseUrl, ownerId), "drafts.coolto");
  return new ApplyDraftStore(path, {
    encode(text) {
      requireEncryption();
      return safeStorage.encryptString(JSON.stringify(scopedEnvelope(apiBaseUrl, ownerId, text)));
    },
    decode(bytes) {
      requireEncryption();
      return requireScopedEnvelope<string>(
        JSON.parse(safeStorage.decryptString(Buffer.from(bytes))), apiBaseUrl, ownerId,
      );
    },
  });
}

function requireEncryption(): void {
  if (!safeStorage.isEncryptionAvailable()) throw new Error("系统安全存储不可用，写的内容没有保存");
}
