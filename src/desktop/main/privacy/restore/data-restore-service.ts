import { randomUUID } from "node:crypto";
import { readFile, stat } from "node:fs/promises";
import { basename } from "node:path";

import { recordLocalDiagnostic } from "../../../../diagnostics/local-event-log.js";
import {
  assertExportFileSize, ExportFileError, openExportEnvelope, parseExportEnvelope, type ExportFileProblem,
} from "../../../../privacy/export-file.js";
import type { ExportEnvelopeV1 } from "../../../../privacy/export-types.js";
import { readMaterialBackup, readRestoreContent, type RestoreContent } from "../../../../privacy/restore-content.js";
import type {
  RestoreCount, RestoreFileView, RestoreKind, RestorePreview, RestoreResult,
} from "../../../shared/types/data-restore.js";
import { planApplyDraftRestore } from "./apply-draft-plan.js";
import { planBusinessRestore } from "./business-plan.js";
import { planConversationRestore } from "./conversation-plan.js";
import { planDraftRestore } from "./draft-plan.js";
import { planAnswerRestore, planDeliveryFileRestore, planMaterialRestore } from "./file-plan.js";
import { planFollowedCompanyRestore } from "./followed-company-plan.js";
import { planMutedInterviewRestore } from "./muted-interview-plan.js";
import { recordCounts, type RestoreInput, type RestorePart, type RestoreTargets } from "./restore-plan.js";
import { planSearchSettingsRestore } from "./search-settings-plan.js";

/**
 * Files first, then what points at them. Each part skips what is already here, so a restore that
 * was cut short is finished by running it again.
 */
const PARTS: readonly RestorePart[] = [
  onItsOwn("delivery_file", planDeliveryFileRestore, (content) => content.deliveryFiles),
  // Before the interviews: only one that is not here yet takes its switch from the file.
  onItsOwn("reminder_off", planMutedInterviewRestore, (content) => content.mutedInterviews),
  planBusinessRestore,
  onItsOwn("material", planMaterialRestore, (content) => content.materials),
  onItsOwn("answer", planAnswerRestore, (content) => content.answers),
  onItsOwn("apply_draft", planApplyDraftRestore, (content) => content.applyDrafts),
  planDraftRestore, planConversationRestore,
  onItsOwn("followed_company", planFollowedCompanyRestore, (content) => content.followedCompanies),
  onItsOwn("job_search", planSearchSettingsRestore, (content) => content.jobSearch),
];

/** These are kept in one list each. A damaged list here costs its own records, not the others. */
function onItsOwn(
  kind: RestoreKind, part: RestorePart, records: (content: RestoreContent) => readonly unknown[],
): RestorePart {
  return (input) => part(input).catch((error: unknown) => {
    // A file that is locked now can be read in a moment, so that is for the user to try again.
    if (/^E[A-Z]+$/u.test(String((error as NodeJS.ErrnoException | undefined)?.code))) throw error;
    return {
      counts: [{ kind, added: 0, existing: 0, invalid: records(input.content).length, noRoom: 0, listUnreadable: true }],
      write: async () => undefined,
    };
  });
}

const PROBLEMS: Record<ExportFileProblem, string> = {
  not_an_export: "这不是 Coolto 的数据导出文件，请重新选择。",
  newer: "这个文件由更新版本的 Coolto 导出，请先更新 Coolto 再恢复。",
  too_large: "文件超过 256 MiB，无法恢复。",
  damaged: "导出文件已损坏或不完整，请换一份导出文件。",
  passphrase: "导出密码不正确，请重新输入。",
};

interface OpenFile {
  id: string;
  exportedAt: string;
  /** Absent for a backup without a password: its content is there at once. */
  envelope?: ExportEnvelopeV1;
  content?: RestoreContent;
  /** The preview told the user that data which does not open will be moved aside. */
  setAside?: boolean;
}

export interface DataRestoreOptions {
  chooseFile(): Promise<string | undefined>;
  /** The open workspace; nothing when its data does not open. */
  targets(): Promise<RestoreTargets | undefined>;
  /** Moves data that does not open aside and starts an empty workspace. */
  makeRoom(): Promise<void>;
  assertIdle(): void;
  /** Stops the work that goes on by itself, which would write back what it read before the restore. */
  quiesce(): Promise<void>;
}

/** Reads one export at a time. The page only ever gets an id, the file name and counts. */
export class DataRestoreService {
  #file: OpenFile | undefined;
  #busy = false;

  public constructor(private readonly options: DataRestoreOptions) {}

  public async choose(): Promise<RestoreFileView | undefined> {
    const path = await this.options.chooseFile();
    if (!path) return undefined;
    return explained(async () => {
      const sizeBytes = (await stat(path)).size;
      assertExportFileSize(sizeBytes);
      const file = openFile(await readFile(path, "utf8"));
      this.#file = file;
      return {
        restoreId: file.id, fileName: basename(path), sizeBytes,
        ...(file.content ? { noPassphrase: true as const } : {}),
      };
    });
  }

  public async open(restoreId: string, passphrase: string): Promise<RestorePreview> {
    const file = this.#current(restoreId);
    file.content ??= await explained(async () => {
      if (!passphrase) throw new Error("请输入导出密码");
      const body = await openExportEnvelope(file.envelope!, passphrase);
      try {
        return readRestoreContent(body);
      } catch {
        throw new ExportFileError("damaged");
      }
    });
    const targets = await this.options.targets();
    file.setAside = !targets;
    return {
      restoreId, exportedAt: file.exportedAt, setAside: file.setAside,
      counts: targets ? await this.#run(file, targets, false) : recordCounts(file.content),
    };
  }

  public async apply(restoreId: string): Promise<RestoreResult> {
    const file = this.#current(restoreId);
    if (!file.content) throw new Error("请先输入导出密码");
    this.options.assertIdle();
    if (this.#busy) throw new Error("正在恢复，请稍候");
    this.#busy = true;
    try {
      const targets = await this.#openTargets(file);
      await this.options.quiesce();
      const counts = await this.#run(file, targets, true);
      this.#file = undefined;
      recordLocalDiagnostic({
        action: "data_restore", phase: "success",
        detail: { added: counts.reduce((total, count) => total + count.added, 0) },
      });
      return { counts };
    } catch (cause: unknown) {
      recordLocalDiagnostic({ action: "data_restore", phase: "failure" });
      if (cause instanceof WorkspaceClosedError) throw new Error(cause.message, { cause: cause.cause });
      const reason = (cause as NodeJS.ErrnoException | undefined)?.code === "ENOSPC"
        ? "磁盘空间不足。" : "";
      throw new RestoreIncompleteError(`恢复没有全部完成。${reason}已恢复的内容会保留，原有数据没有改动，可以用同一个文件再试一次。`, { cause });
    } finally {
      this.#busy = false;
    }
  }

  public cancel(restoreId: string): void {
    if (this.#file?.id === restoreId && !this.#busy) this.#file = undefined;
  }

  #current(restoreId: string): OpenFile {
    if (!this.#file || this.#file.id !== restoreId) throw new Error("请重新选择导出文件");
    return this.#file;
  }

  async #openTargets(file: OpenFile): Promise<RestoreTargets> {
    const open = await this.options.targets();
    if (open) return open;
    try {
      if (file.setAside) await this.options.makeRoom();
    } catch (cause: unknown) {
      throw new WorkspaceClosedError(cause instanceof Error ? cause.message : CLOSED, { cause });
    }
    const opened = file.setAside ? await this.options.targets() : undefined;
    if (!opened) throw new WorkspaceClosedError(CLOSED);
    return opened;
  }

  async #run(file: OpenFile, targets: RestoreTargets, write: boolean): Promise<RestoreCount[]> {
    const input: RestoreInput = {
      content: file.content!, exportedAt: file.exportedAt, targets, deliveryFileIds: new Map(),
    };
    const counts: RestoreCount[] = [];
    for (const part of PARTS) {
      const plan = await part(input);
      counts.push(...plan.counts);
      if (write) await plan.write();
    }
    return counts.filter((count) => count.added + count.existing + count.invalid + count.noRoom > 0);
  }
}

const CLOSED = "本机数据现在打不开，没有恢复任何内容。请重新启动 Coolto 后再试。";

/** Some of it is restored and some is not: pages show neither until they load again. */
export class RestoreIncompleteError extends Error {}

/** Nothing was restored, because there is no workspace to restore into. */
class WorkspaceClosedError extends Error {}

function openFile(text: string): OpenFile {
  const id = randomUUID();
  let backup;
  try { backup = readMaterialBackup(text); } catch { throw new ExportFileError("damaged"); }
  if (backup) return { id, ...backup };
  const envelope = parseExportEnvelope(text);
  return { id, envelope, exportedAt: envelope.createdAt };
}

async function explained<T>(task: () => Promise<T>): Promise<T> {
  try {
    return await task();
  } catch (error: unknown) {
    if (error instanceof ExportFileError) throw new Error(PROBLEMS[error.reason]);
    const code = (error as NodeJS.ErrnoException | undefined)?.code;
    if (typeof code === "string") throw new Error("无法读取这个文件，请确认它还在原来的位置，并且没有被其他程序占用。");
    throw error;
  }
}
