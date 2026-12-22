import { recordLocalDiagnostic } from "../../../diagnostics/local-event-log.js";
import type { SyncEntityType } from "../../../sync/types.js";
import type { WorkspaceCheck, WorkspaceProblem } from "../../shared/types/data-recovery.js";
import type { LocalClearResult } from "../privacy/local-clear-service.js";
import type { LocalSyncStore } from "../sync/local-sync-store.js";
import { setAsideLocalData } from "./set-aside.js";
import { opensAgainLater, workspaceProblem } from "./workspace-problem.js";

const ENTITY_TYPES: readonly SyncEntityType[] = [
  "user_profile", "experience", "job_description", "resume", "application",
  "application_status_event", "interview_round", "application_note", "reminder", "user_preference",
];

export interface WorkspaceRecoveryOptions {
  userData: string;
  apiBaseUrl: string;
  /** Starts the local user and opens the database; undefined until consent was given. */
  openStore(): Promise<Pick<LocalSyncStore, "listReadableEntities"> | undefined>;
  /** Everything built on top of the database. */
  openServices(): Promise<unknown>;
  /** Closes whatever is open, so files can be moved or deleted and the next try starts afresh. */
  close(): Promise<void>;
  /** The id the saved data belongs to; undefined when nothing on this computer tells. */
  ownerId(): Promise<string | undefined>;
  /** Whether what is stored beside the database can still be decrypted. */
  restReadable(ownerId: string): Promise<boolean>;
  clear(ownerId: string | undefined): Promise<LocalClearResult>;
}

/** Finds out whether the saved data opens, and gets the app going again when it does not. */
export class WorkspaceRecovery {
  public constructor(private readonly options: WorkspaceRecoveryOptions) {}

  public async check(): Promise<WorkspaceCheck> {
    try {
      const store = await this.options.openStore();
      if (!store) return { problem: null };
      assertReadable(store);
      await this.options.openServices();
      return { problem: null };
    } catch (error: unknown) {
      const problem = workspaceProblem(error);
      recordLocalDiagnostic({ action: "app_start", phase: "failure", detail: { stage: "open_workspace", problem } });
      console.error("[workspace] local data does not open", problem, error);
      return { problem };
    }
  }

  /**
   * Makes room for a restore: what does not open is moved into a dated folder inside the data
   * folder. The database alone when the rest opens without it, otherwise everything.
   */
  public async makeRoom(): Promise<void> {
    const { problem } = await this.check();
    if (problem === null) return;
    if (opensAgainLater(problem)) throw new Error(LATER[problem] ?? "本机数据暂时打不开，请稍后再试。");
    const { userData, apiBaseUrl } = this.options;
    await this.options.close();
    const ownerId = await this.options.ownerId();
    const databaseOnly = ownerId !== undefined && problem !== "identity" && await this.options.restReadable(ownerId);
    await setAsideLocalData({ userData, apiBaseUrl, ownerId, databaseOnly }).catch((cause: unknown) => {
      throw new Error("打不开的数据没能移开，可能有其他程序正在使用这些文件。没有数据被删除，请关闭那些程序后再试。", { cause });
    });
    const next = await this.check();
    if (next.problem === null) return;
    if (!databaseOnly || opensAgainLater(next.problem)) throw new Error("移开打不开的数据后，仍无法建立新的工作区。没有数据被删除，请重新启动 Coolto 后再试。");
    await this.options.close();
    await setAsideLocalData({ userData, apiBaseUrl, ownerId });
    if ((await this.check()).problem !== null) {
      throw new Error("移开打不开的数据后，仍无法建立新的工作区。没有数据被删除，请重新启动 Coolto 后再试。");
    }
  }

  public async clear(): Promise<LocalClearResult> {
    await this.options.close();
    return this.options.clear(await this.options.ownerId());
  }
}

const LATER: Partial<Record<WorkspaceProblem, string>> = {
  secure_storage: "系统的安全存储现在不可用，请先解锁或恢复它，再重新打开 Coolto。",
  busy: "本机数据正被其他程序使用，请关闭那个程序后再试。",
  disk_full: "磁盘空间不足，请腾出一些空间后再试。",
  no_access: "Coolto 没有权限读写数据文件夹，请检查该文件夹的权限后再试。",
};

/** A key that fits nothing makes every list fail; one damaged record is left to its own page. */
function assertReadable(store: Pick<LocalSyncStore, "listReadableEntities">): void {
  let failure: unknown;
  for (const type of ENTITY_TYPES) {
    const { entities, damaged } = store.listReadableEntities(type);
    if (entities.length > 0) return;
    failure ??= damaged[0];
  }
  if (failure) throw failure;
}
