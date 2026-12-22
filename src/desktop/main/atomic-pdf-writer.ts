import { randomUUID } from "node:crypto";
import { unlink, writeFile } from "node:fs/promises";
import { basename, dirname, join } from "node:path";

import { renameWithRetry } from "./atomic-rename.js";

export interface AtomicPdfFileOperations {
  write(path: string, data: Uint8Array): Promise<void>;
  rename(source: string, target: string): Promise<void>;
  remove(path: string): Promise<void>;
}

const NODE_FILE_OPERATIONS: AtomicPdfFileOperations = {
  write: (path, data) => writeFile(path, data, { flag: "wx", flush: true }),
  // Defender/OneDrive/the indexer briefly lock fresh files in Documents.
  rename: renameWithRetry,
  remove: unlink,
};

export async function atomicWritePdf(
  filePath: string,
  pdf: Uint8Array,
  operations: AtomicPdfFileOperations = NODE_FILE_OPERATIONS,
): Promise<void> {
  const temporaryPath = join(dirname(filePath), temporaryName(basename(filePath)));
  // Set before writing: a write that fails part-way (disk full) still leaves
  // a partial file in the user's folder that must be removed.
  let temporaryCreated = true;
  try {
    await operations.write(temporaryPath, pdf);
    await operations.rename(temporaryPath, filePath);
    temporaryCreated = false;
  } finally {
    if (temporaryCreated) {
      await operations.remove(temporaryPath).catch(() => undefined);
    }
  }
}

/** Sibling temp name; falls back to a short one past the 255-byte name limit. */
function temporaryName(fileName: string): string {
  const id = randomUUID();
  const sibling = `.${fileName}.${id}.tmp`;
  return Buffer.byteLength(sibling, "utf8") <= 255 ? sibling : `.${id}.pdf.tmp`;
}
