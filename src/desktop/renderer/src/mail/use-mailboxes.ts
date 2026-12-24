import type { DesktopApi, FoundNoticeView, MailboxState } from "@desktop/types";
import { onBeforeUnmount, onMounted, ref, shallowRef } from "vue";

import { ipcErrorText } from "../app/ipc-error-text";

/** The connected mailboxes, read again whenever a look at them ends. With `notices`, also what was found. */
export function useMailboxes(api: Pick<DesktopApi, "mailboxes" | "data">, notices = false) {
  const state = shallowRef<MailboxState>();
  const found = shallowRef<FoundNoticeView[]>([]);
  const error = ref<string>();
  let turn = 0;
  let unsubscribe: (() => void)[] = [];

  async function load(): Promise<void> {
    const own = turn += 1;
    try {
      const [next, items] = await Promise.all([api.mailboxes.state(), notices ? api.mailboxes.found() : []]);
      if (own !== turn) return;
      state.value = next;
      found.value = items;
    } catch (cause) {
      if (own === turn) error.value = ipcErrorText(cause);
    }
  }

  async function run(work: () => Promise<unknown>): Promise<void> {
    error.value = undefined;
    try { await work(); }
    catch (cause) { error.value = ipcErrorText(cause); }
    await load();
  }

  onMounted(() => {
    unsubscribe = [
      api.mailboxes.onChanged(() => void load()),
      // Saving an interview by hand can settle what was found.
      ...notices ? [api.data.onChanged(() => void load())] : [],
    ];
    void load();
  });
  onBeforeUnmount(() => { turn = -1; unsubscribe.forEach((stop) => stop()); });

  return {
    state, found, error, load,
    check: (id?: string) => run(() => api.mailboxes.check(id)),
    disconnect: (id: string) => run(() => api.mailboxes.disconnect(id)),
    setNotify: (notify: boolean) => run(() => api.mailboxes.setNotify(notify)),
    dismiss: (id: string) => run(() => api.mailboxes.dismiss(id)),
  };
}
