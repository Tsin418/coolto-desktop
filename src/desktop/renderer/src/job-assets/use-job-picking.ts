import { computed, ref, shallowRef, type Ref } from "vue";

import type { JobRepositoryJd } from "@desktop/types";

export const pickable = (jd: JobRepositoryJd): boolean => !jd.archived && !jd.applications.length;

/** Ticking several saved jobs to apply for them one after another. */
export function useJobPicking(all: Ref<readonly JobRepositoryJd[]>, shown: Ref<readonly JobRepositoryJd[]>) {
  const on = ref(false);
  const ids = shallowRef<ReadonlySet<string>>(new Set());
  /** A job applied for or deleted meanwhile is not taken along. */
  const chosen = computed(() => all.value.filter((jd) => ids.value.has(jd.id) && pickable(jd)).map(({ id }) => id));

  function toggle(id: string): void {
    const next = new Set(ids.value);
    if (!next.delete(id)) next.add(id);
    ids.value = next;
  }
  function start(): void { ids.value = new Set(); on.value = true; }
  function stop(): void { on.value = false; }
  /** Those on the list now, whatever was ticked before under another search stays. */
  function selectAll(): void {
    ids.value = new Set([...ids.value, ...shown.value.filter(pickable).map(({ id }) => id)]);
  }

  return { chosen, on, picked: computed(() => on.value ? ids.value : undefined), selectAll, start, stop, toggle };
}

export type JobPicking = ReturnType<typeof useJobPicking>;
