import { ref } from "vue";

import type { JdFormInput, JdWriteProposal, JobRepositoryJd } from "@desktop/types";
import { ipcErrorText } from "../app/ipc-error-text";
import { desktopApi } from "../lib/desktop-api";

/** Adding, editing, archiving and deleting a job from the job library, without the Agent. */
export function useJdMaintenance(options: {
  load(): Promise<void>;
  /** Shows the job, whatever search or filter is set. */
  show(jdId: string): void;
  setError(message: string | undefined): void;
}) {
  const editing = ref<{ jd?: JobRepositoryJd }>();
  const deleting = ref<JobRepositoryJd>();
  const proposal = ref<JdWriteProposal>();
  const busy = ref(false);
  const error = ref<string>();
  const api = desktopApi.jobAssets;

  function openCreate(): void { reset(); editing.value = {}; }
  function openEdit(jd: JobRepositoryJd): void { reset(); editing.value = { jd }; }
  function openDelete(jd: JobRepositoryJd): void { reset(); deleting.value = jd; }
  function back(): void { proposal.value = undefined; error.value = undefined; }

  function reset(): void {
    editing.value = undefined; deleting.value = undefined;
    proposal.value = undefined; error.value = undefined;
  }

  /** The form is the confirmation; a second question only comes when a similar job exists. */
  async function save(input: JdFormInput): Promise<void> {
    const jd = editing.value?.jd;
    await run(async () => {
      const prepared = jd
        ? await api.prepareJdUpdate({ jdId: jd.id, changes: input })
        : await api.prepareJdCreate(input);
      if (prepared.duplicate) { proposal.value = prepared; return; }
      await finish(prepared);
    });
  }

  async function confirm(): Promise<void> {
    const prepared = proposal.value;
    if (prepared) await run(() => finish(prepared));
  }

  async function remove(): Promise<void> {
    const jd = deleting.value;
    if (jd) await run(async () => {
      await api.executeJdProposal((await api.prepareJdDelete(jd.id)).id);
      reset();
      await options.load();
    });
  }

  /** Reversible with one click, so it asks nothing. */
  async function setArchived(jd: JobRepositoryJd, archived: boolean): Promise<void> {
    options.setError(undefined);
    await run(async () => {
      await api.executeJdProposal((await api.prepareJdStatus({ jdId: jd.id, archived })).id);
      reset();
      await options.load();
      if (!archived) options.show(jd.id);
    });
    if (error.value && !deleting.value) options.setError(error.value);
  }

  function openExisting(jdId: string): void {
    reset();
    options.show(jdId);
  }

  async function finish(prepared: JdWriteProposal): Promise<void> {
    const { jdId } = await api.executeJdProposal(prepared.id);
    reset();
    await options.load();
    options.show(jdId);
  }

  async function run(action: () => Promise<void>): Promise<void> {
    if (busy.value) return;
    busy.value = true;
    error.value = undefined;
    try {
      await action();
    } catch (cause) {
      proposal.value = undefined;
      error.value = ipcErrorText(cause, "岗位操作失败");
    } finally {
      busy.value = false;
    }
  }

  return {
    editing, deleting, proposal, busy, error,
    openCreate, openEdit, openDelete, openExisting, back, close: reset,
    save, confirm, remove, setArchived,
  };
}
