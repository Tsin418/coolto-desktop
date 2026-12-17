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
import { translate } from "../i18n/locale";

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
      error.value = translate(messageOf(cause, "加载投递追踪失败"));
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
      const index = applications.value.findIndex((item) => item.id === updated.id);
      if (index >= 0) applications.value[index] = updated;
      else applications.value.unshift(updated);
      if (selected.value?.id === updated.id) selected.value = updated;
      return updated;
    } catch (cause: unknown) {
      error.value = translate(messageOf(cause, "保存投递记录失败"));
      throw cause;
    } finally {
      busy.value = false;
    }
  }

  async function run<T>(action: () => Promise<T>, fallback: string): Promise<T> {
    busy.value = true;
    error.value = undefined;
    try {
      return await action();
    } catch (cause: unknown) {
      error.value = translate(messageOf(cause, fallback));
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

function messageOf(cause: unknown, fallback: string): string {
  return cause instanceof Error && cause.message ? cause.message : fallback;
}
function isApplicationRecord(
  value: ApplicationRecord | ApplicationTombstone,
): value is ApplicationRecord {
  return "companyName" in value;
}
