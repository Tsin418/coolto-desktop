/** Which saved jobs have an application, so the offer to apply to a batch counts the ones left. */
import { onBeforeUnmount, onMounted, shallowRef } from "vue";

import type { DesktopApi } from "@desktop/types";

export function useAppliedJobs(api: Pick<DesktopApi, "applications" | "data">) {
  const applied = shallowRef<ReadonlySet<string>>(new Set());
  let unsubscribe: (() => void) | undefined;
  async function load(): Promise<void> {
    // Unread records leave every job on offer; the queue itself skips the applied ones.
    const items = await api.applications.list({ limit: 500 }).then((page) => page.items, () => undefined);
    if (items) applied.value = new Set(items.flatMap((item) => item.jdId ? [item.jdId] : []));
  }
  onMounted(() => { unsubscribe = api.data.onChanged(() => void load()); void load(); });
  onBeforeUnmount(() => unsubscribe?.());
  return applied;
}
