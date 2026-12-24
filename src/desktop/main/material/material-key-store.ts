import { randomBytes } from "node:crypto";
import { readFile, readdir } from "node:fs/promises";
import { join } from "node:path";

import { safeStorage } from "electron";

import { isBlankFile, writeFileDurably } from "../sync/durable-file-write.js";

const KEY_FILE = "repository.key";
const KEY_BYTES = 32;

export const LOST_MATERIAL_KEY =
  "「附件与材料」的密钥文件缺失或已损坏，已保存的材料暂时无法读取。数据没有被改动，请从备份恢复 Coolto 数据文件夹里 materials 中的 repository.key 后重新启动；没有备份时，可把 materials 文件夹移到别处，Coolto 会以空「附件与材料」启动。";

/**
 * Returns the key of the material repository in `root`, creating one only when nothing there
 * was encrypted yet. Undefined means the key is lost: a new one could never read the stored
 * materials, while the original, put back from a backup, still can.
 */
export async function loadOrCreateMaterialKey(root: string): Promise<Buffer | undefined> {
  const path = join(root, KEY_FILE);
  const stored = await readFile(path).catch((error: unknown) => {
    if ((error as NodeJS.ErrnoException).code === "ENOENT") return undefined;
    throw error;
  });
  const key = stored && !isBlankFile(stored) ? decryptKey(stored) : undefined;
  if (key) return key;
  if (await holdsEncryptedFiles(root)) return undefined;
  const created = randomBytes(KEY_BYTES);
  await writeFileDurably(path, safeStorage.encryptString(created.toString("base64")));
  return created;
}

function decryptKey(stored: Buffer): Buffer | undefined {
  try {
    const key = Buffer.from(safeStorage.decryptString(stored), "base64");
    return key.length === KEY_BYTES ? key : undefined;
  } catch {
    return undefined;
  }
}

/** Catalogs, records and the proposal journal end in .enc, raw files in .bin. */
async function holdsEncryptedFiles(root: string): Promise<boolean> {
  const entries = await readdir(root, { recursive: true, withFileTypes: true }).catch((error: unknown) => {
    if ((error as NodeJS.ErrnoException).code === "ENOENT") return [];
    throw error;
  });
  return entries.some((entry) => entry.isFile() && /\.(?:enc|bin)$/u.test(entry.name));
}
