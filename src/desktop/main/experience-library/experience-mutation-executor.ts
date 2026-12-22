import type { ExperienceExecutionResult } from "../../../experience/maintenance-types.js";
import type { EnqueueMutation } from "../sync/local-sync-types.js";
import type { LocalSyncStore } from "../sync/local-sync-store.js";
import { ExperienceRevisionArchive } from "./experience-revision-archive.js";
import { toExperienceDetail } from "./experience-sync-mapping.js";

export type ExperienceExecution =
  | { mode: "enqueue"; mutation: EnqueueMutation }
  | { mode: "replace_blocked"; mutation: EnqueueMutation }
  | {
      mode: "save_as_new";
      sourceExperienceId: string;
      mutation: EnqueueMutation;
    }
  | { mode: "accept_server"; experienceId: string };

export class ExperienceMutationExecutor {
  readonly #archive: ExperienceRevisionArchive;

  public constructor(
    private readonly local: LocalSyncStore,
    private readonly trigger: () => void,
  ) {
    this.#archive = new ExperienceRevisionArchive(local.revisions);
  }

  public execute(execution: ExperienceExecution): ExperienceExecutionResult {
    if (execution.mode === "accept_server") {
      this.#archive.keepReplaced(this.local.getEntity("experience", execution.experienceId), null);
      this.local.acceptServer("experience", execution.experienceId);
      const resolved = this.local.getEntity("experience", execution.experienceId);
      return {
        experience: resolved ? toExperienceDetail(resolved) : null,
        removedLocal: !resolved,
      };
    }
    this.#keepReplaced([execution.mutation]);
    if (execution.mode === "save_as_new") {
      this.local.saveBlockedAsNew(
        "experience",
        execution.sourceExperienceId,
        execution.mutation,
      );
    } else if (execution.mode === "replace_blocked") {
      this.local.replaceBlocked(execution.mutation);
    } else {
      this.local.enqueue(execution.mutation);
    }
    if (execution.mutation.action === "delete") this.#archive.forget(execution.mutation.entityId);
    this.trigger();
    const entity = this.local.getEntity(
      "experience",
      execution.mutation.entityId,
    );
    if (!entity) throw new Error("经历本地写入失败");
    return { experience: toExperienceDetail(entity), removedLocal: false };
  }

  public executeMany(executions: readonly ExperienceExecution[]): ExperienceExecutionResult[] {
    const mutations = executions.map((execution) => {
      if (execution.mode !== "enqueue") {
        throw new Error("批量经历修正只支持普通新建或更新");
      }
      return execution.mutation;
    });
    this.#keepReplaced(mutations);
    this.local.enqueueMany(mutations);
    this.trigger();
    return mutations.map((mutation) => {
      const entity = this.local.getEntity("experience", mutation.entityId);
      if (!entity) throw new Error("经历批量本地写入失败");
      return { experience: toExperienceDetail(entity), removedLocal: false };
    });
  }

  /** The registry lets a batch hold each experience once, so what is stored now is what is replaced. */
  #keepReplaced(mutations: readonly EnqueueMutation[]): void {
    for (const { entityId, action, localPayload } of mutations) {
      if (!localPayload || action === "delete") continue;
      this.#archive.keepReplaced(
        this.local.getEntity("experience", entityId), localPayload.currentRevisionId as string | undefined);
    }
  }
}
