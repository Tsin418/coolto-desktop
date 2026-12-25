/** The file of the latest imports. It names companies and jobs, so it is encrypted. */
import { readFile } from "node:fs/promises";
import { join } from "node:path";

import { app, safeStorage } from "electron";

import { localScopeKey, requireScopedEnvelope, scopedEnvelope } from "../../../privacy/local-scope.js";
import { writeFileDurably } from "../sync/durable-file-write.js";
import { SheetImportBatchStore } from "./sheet-import-batch-store.js";

const stores = new Set<SheetImportBatchStore>();

/** A clear or a restore waits for it. */
export function sheetImportsWritten(): Promise<unknown> {
  return Promise.all([...stores].map((store) => store.written()));
}

/** Not part of a backup: it only serves to take back what was done on this computer. */
export function electronSheetImportBatches(apiBaseUrl: string, ownerId: string, isOpen: () => boolean): SheetImportBatchStore {
  const path = join(app.getPath("userData"), "sheet-import", localScopeKey(apiBaseUrl, ownerId), "batches.coolto");
  const store = new SheetImportBatchStore({
    read: async () => {
      const encrypted = await readFile(path).catch((error: NodeJS.ErrnoException) => {
        if (error.code === "ENOENT") return undefined;
        throw error;
      });
      if (!encrypted) return undefined;
      // One that does not open costs the undo of past imports and nothing else.
      try { return requireScopedEnvelope(JSON.parse(safeStorage.decryptString(encrypted)), apiBaseUrl, ownerId); }
      catch { return undefined; }
    },
    write: async (batches) => {
      // Cleared or closed meanwhile: nothing may be written back.
      if (!isOpen()) return;
      if (!safeStorage.isEncryptionAvailable()) throw new Error("系统安全存储不可用，存不下导入记录");
      await writeFileDurably(path, safeStorage.encryptString(JSON.stringify(scopedEnvelope(apiBaseUrl, ownerId, batches))));
    },
  });
  stores.add(store);
  return store;
}
