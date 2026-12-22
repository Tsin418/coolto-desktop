import { ref } from "vue";

import type {
  ApplicationCreateInput,
  ApplicationRecord,
  ApplicationReferenceOptions,
  ApplicationStatus,
  ApplicationTombstone,
  ApplicationUpdateInput,
  ApplicationWriteProposal,
} from "@desktop/types";
import { desktopApi } from "../lib/desktop-api";
import { mergeApplicationUpdate } from "./application-edit";
import { ipcErrorText } from "../app/ipc-error-text";

export function useApplicationTracker() {
  const applications = ref<ApplicationRecord[]>([]);
  const references = ref<ApplicationReferenceOptions>({ jds: [], resumes: [] });
  const selected = ref<ApplicationRecord>();
  const loading = ref(false);
  const busy = ref(false);
  const error = ref<string>();

  async function load(): Promise<void> {
    loading.value = true;
    error.value = undefined;
    try {
      const [items, availableReferences] = await Promise.all([
        listAllApplications(),
        desktopApi.applications.references(),
      ]);
      applications.value = items;
      references.value = availableReferences;
      if (selected.value) {
        selected.value = applications.value.find(
          (item) => item.id === selected.value?.id,
        );
      }
    } catch (cause: unknown) {
      error.value = ipcErrorText(cause, "加载投递追踪失败");
    } finally {
      loading.value = false;
    }
  }

  async function create(input: ApplicationCreateInput): Promise<void> {
    const proposal = await prepareCreate(input);
    await executeProposal(proposal.id);
  }

  async function prepareCreate(
    input: ApplicationCreateInput,
  ): Promise<ApplicationWriteProposal> {
    return run(() => desktopApi.applications.prepareCreate(input), "检查投递信息失败");
  }

  async function prepareUpdate(
    id: string,
    changes: ApplicationUpdateInput,
  ): Promise<ApplicationWriteProposal> {
    return run(
      () => desktopApi.applications.prepareUpdate({ applicationId: id, changes }),
      "检查关联纠正失败",
    );
  }

  async function executeProposal(proposalId: string): Promise<ApplicationRecord> {
    return mutate(async () => {
      const result = await desktopApi.applications.executeProposal(proposalId);
      if (!isApplicationRecord(result)) throw new Error("确认内容不是投递记录");
      return result;
    });
  }

  /**
   * The user's edits of `base` on top of the stored record, which mail processing may
   * have changed since. When both changed one field, the newer record is shown under
   * the user's edits and the save stops, so a second save is an informed one.
   */
  async function reconcile(
    base: ApplicationRecord,
    changes: ApplicationUpdateInput,
  ): Promise<ApplicationUpdateInput> {
    return run(async () => {
      const live = await desktopApi.applications.get(base.id);
      const merged = mergeApplicationUpdate(base, changes, live);
      if (merged) return merged;
      adopt(live);
      throw new Error("投递记录已变化，请重新检查后再确认");
    }, "保存投递记录失败");
  }

  async function update(id: string, changes: ApplicationUpdateInput): Promise<void> {
    const proposal = await prepareUpdate(id, changes);
    await executeProposal(proposal.id);
  }

  async function transition(
    application: ApplicationRecord,
    toStatus: ApplicationStatus,
    reason: string | null,
  ): Promise<void> {
    const proposal = await run(
      () => desktopApi.applications.prepareTransition({
        applicationId: application.id,
        transition: { toStatus, reason },
      }),
      "检查状态迁移失败",
    );
    await executeProposal(proposal.id);
  }

  async function remove(application: ApplicationRecord): Promise<void> {
    const proposal = await run(
      () => desktopApi.applications.prepareDelete(application.id),
      "检查删除投递失败",
    );
    await run(async () => {
      const result = await desktopApi.applications.executeProposal(proposal.id);
      if (isApplicationRecord(result)) throw new Error("确认内容不是删除结果");
      applications.value = applications.value.filter((item) => item.id !== application.id);
      if (selected.value?.id === application.id) selected.value = undefined;
    }, "删除投递记录失败");
  }

  async function mutate(action: () => Promise<ApplicationRecord>): Promise<ApplicationRecord> {
    busy.value = true;
    error.value = undefined;
    try {
      const updated = await action();
      adopt(updated);
      return updated;
    } catch (cause: unknown) {
      error.value = ipcErrorText(cause, "保存投递记录失败");
      throw cause;
    } finally {
      busy.value = false;
    }
  }

  function adopt(updated: ApplicationRecord): void {
    const index = applications.value.findIndex((item) => item.id === updated.id);
    if (index >= 0) applications.value[index] = updated;
    else applications.value.unshift(updated);
    if (selected.value?.id === updated.id) selected.value = updated;
  }

  async function run<T>(action: () => Promise<T>, fallback: string): Promise<T> {
    busy.value = true;
    error.value = undefined;
    try {
      return await action();
    } catch (cause: unknown) {
      error.value = ipcErrorText(cause, fallback);
      throw cause;
    } finally {
      busy.value = false;
    }
  }

  return {
    applications,
    references,
    selected,
    loading,
    busy,
    error,
    load,
    create,
    prepareCreate,
    prepareUpdate,
    executeProposal,
    reconcile,
    update,
    transition,
    remove,
  };
}

/** Board, timeline and calendar need every application, not the default first page. */
async function listAllApplications(): Promise<ApplicationRecord[]> {
  const byId = new Map<string, ApplicationRecord>();
  const seen = new Set<string>();
  let cursor: string | undefined;
  do {
    const page = await desktopApi.applications.list({
      ...(cursor ? { cursor } : {}),
      limit: 500,
    });
    for (const item of page.items) if (!byId.has(item.id)) byId.set(item.id, item);
    cursor = page.nextCursor ?? undefined;
    // A repeated cursor would loop forever; fail with the generic load error.
    if (cursor && seen.has(cursor)) throw new Error();
    if (cursor) seen.add(cursor);
  } while (cursor);
  return [...byId.values()];
}
function isApplicationRecord(
  value: ApplicationRecord | ApplicationTombstone,
): value is ApplicationRecord {
  return "companyName" in value;
}
