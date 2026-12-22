import { randomUUID } from "node:crypto";
import { mkdir, open, unlink } from "node:fs/promises";
import { basename, dirname, join } from "node:path";

import { PrivacyApi } from "../../../api/privacy-api.js";
import { ExportTooLargeError } from "../../../privacy/export-crypto.js";
import { buildExportPackage, type ExportPackageInput } from "../../../privacy/export-package.js";
import { canonicalExportJson } from "../../../privacy/export-canonical.js";
import type { ExportEnvelopeV1, ExportLocalPayload } from "../../../privacy/export-types.js";
import type { CloudExportSnapshotV1 } from "../../../privacy/types.js";
import type { PrivacyExportOptions, PrivacyExportResult } from "../../shared/types/privacy.js";
import { renameWithRetry } from "../atomic-rename.js";
import { recordLocalDiagnostic } from "../../../diagnostics/local-event-log.js";

export interface ExportLocalReadOptions {
  apiBaseUrl: string;
  ownerId: string;
  includeConversations: boolean;
  includeDrafts: boolean;
  includeTasks: boolean;
  includeFiles?: boolean;
}

export interface ExportLocalReader {
  read(options?: ExportLocalReadOptions): Promise<{
    payload: ExportLocalPayload; hasPending: boolean;
    /** Stored items that could not be read and are therefore missing from the payload. */
    unreadable?: number;
  }>;
}

export interface ExportSaveDialog {
  choosePath(suggestedFilename: string): Promise<string | undefined>;
}


export interface DataExportScope {
  ownerId: string;
  apiBaseUrl: string;
  scopeDigest: string;
}

/** Optional OSS/local path: project sync-store business assets without cloud. */
export interface LocalBusinessSnapshotReader {
  read(scope: DataExportScope, onDamaged: (count: number) => void): Promise<CloudExportSnapshotV1 | null>;
}

export class DataExportService {
  public constructor(
    private readonly api: PrivacyApi,
    private readonly local: ExportLocalReader,
    private readonly saveDialog: ExportSaveDialog,
    private readonly getScope: () => DataExportScope,
    private readonly localBusiness: LocalBusinessSnapshotReader | null = null,
    private readonly now: () => Date = () => new Date(),
  ) {}

  public async export(options: PrivacyExportOptions): Promise<PrivacyExportResult> {
    const scope = this.getScope();
    const local = await this.local.read({
      apiBaseUrl: scope.apiBaseUrl,
      ownerId: scope.ownerId,
      includeConversations: options.includeConversations,
      includeDrafts: options.includeDrafts,
      includeTasks: options.includeTasks,
      includeFiles: options.includeFiles,
    });
    if (!sameScope(scope, this.getScope())) throw new Error("账号来源切换期间拒绝导出");
    let snapshot = options.includeCloudAssets ? await this.api.exportSnapshot() : null;
    let snapshotEntriesLocalOnly = false;
    let unreadable = local.unreadable ?? 0;
    if (!snapshot && this.localBusiness) {
      snapshot = await this.localBusiness.read(scope, (count) => { unreadable += count; });
      snapshotEntriesLocalOnly = snapshot !== null;
    }
    if (!sameScope(scope, this.getScope())) throw new Error("账号来源切换期间拒绝导出");
    const mode = options.includeCloudAssets && snapshot
      ? (local.hasPending ? "local_pending" : "synchronized")
      : "offline_stale";
    const envelope = await buildPackage({
      snapshot,
      accountScopeDigest: snapshot?.accountScopeDigest ?? scope.scopeDigest,
      local: local.payload,
      includeConversations: options.includeConversations,
      includeDrafts: options.includeDrafts,
      includeTasks: options.includeTasks,
      includeFiles: options.includeFiles,
      passphrase: options.passphrase,
      mode,
      createdAt: this.now().toISOString(),
      snapshotEntriesLocalOnly,
    });
    if (!sameScope(scope, this.getScope())) throw new Error("账号来源切换期间拒绝导出");
    const suggestedFilename = `coolto-export-v1-${filenameTimestamp(this.now())}.coolto-export.json`;
    const destination = await this.saveDialog.choosePath(suggestedFilename);
    if (!destination) {
      recordLocalDiagnostic({ action: "data_export", phase: "cancelled" });
      return { status: "cancelled", fileName: null, mode: null };
    }
    if (!sameScope(scope, this.getScope())) throw new Error("账号来源切换期间拒绝导出");
    try {
      await writeAtomic(destination, canonicalExportJson(envelope), () => sameScope(scope, this.getScope()));
    } catch (cause: unknown) {
      recordLocalDiagnostic({ action: "data_export", phase: "failure" });
      throw new Error(WRITE_PROBLEMS[String((cause as NodeJS.ErrnoException).code)] ??
        "导出文件写入失败，请重试", { cause });
    }
    recordLocalDiagnostic({
      action: "data_export",
      phase: "success",
      detail: {
        mode,
        includeConversations: options.includeConversations,
        includeDrafts: options.includeDrafts,
        includeTasks: options.includeTasks,
        includeFiles: options.includeFiles,
        includeCloudAssets: options.includeCloudAssets,
      },
    });
    return { status: "exported", fileName: basename(destination), mode, unreadable };
  }
}

const WRITE_PROBLEMS: Record<string, string> = {
  ENOSPC: "磁盘空间不足，导出没有完成。请清理空间或换一个位置。",
  EACCES: "这个位置不能写入，请换一个文件夹。",
  EPERM: "这个位置不能写入，请换一个文件夹。",
  EROFS: "这个位置不能写入，请换一个文件夹。",
};

async function buildPackage(input: ExportPackageInput): Promise<ExportEnvelopeV1> {
  try {
    return await buildExportPackage(input);
  } catch (cause: unknown) {
    if (!(cause instanceof ExportTooLargeError)) throw cause;
    throw new Error(input.includeFiles
      ? "内容超过导出上限 256 MiB。请取消勾选“上传的材料和原始简历文件”后重试，文件需要另行保存。"
      : "内容超过导出上限 256 MiB，请减少勾选的内容后重试。", { cause });
  }
}

function sameScope(left: DataExportScope, right: DataExportScope): boolean {
  return left.ownerId === right.ownerId &&
    left.apiBaseUrl === right.apiBaseUrl &&
    left.scopeDigest === right.scopeDigest;
}
async function writeAtomic(
  destination: string,
  content: string,
  isCurrentOwner: () => boolean = () => true,
): Promise<void> {
  await mkdir(dirname(destination), { recursive: true, mode: 0o700 });
  // Same folder keeps the rename atomic; a fixed short name keeps it legal for any
  // destination name the save dialog accepts (255 units on Windows, 255 bytes on macOS).
  const temporary = join(dirname(destination), `.coolto-export-${randomUUID().slice(0, 8)}.tmp`);
  const handle = await open(temporary, "wx", 0o600);
  let failure: unknown;
  try {
    await handle.writeFile(content, "utf8");
    await handle.sync();
  } catch (error: unknown) {
    failure = error;
  }
  try {
    await handle.close();
  } catch (error: unknown) {
    failure ??= error;
  }
  if (failure) {
    await unlink(temporary).catch(() => undefined);
    throw failure;
  }
  if (!isCurrentOwner()) {
    await unlink(temporary).catch(() => undefined);
    throw new Error("账号切换期间拒绝导出");
  }
  try {
    await renameWithRetry(temporary, destination);
  } catch (error: unknown) {
    await unlink(temporary).catch(() => undefined);
    throw error;
  }
}

function filenameTimestamp(value: Date): string {
  const local = new Date(value.getTime() - value.getTimezoneOffset() * 60_000);
  return local.toISOString().slice(0, 19).replace(/:/gu, "-");
}
