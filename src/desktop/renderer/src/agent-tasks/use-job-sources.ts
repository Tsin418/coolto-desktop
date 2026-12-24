import { computed, shallowRef } from "vue";

import type { DesktopApi, JobBoardView, JobSearchState } from "../../../shared/types.js";
import { desktopErrorMessage } from "../chat/desktop-error-message.js";

export const MAX_JOB_SOURCES = 4;

/** Companies whose careers pages a task reads. The page itself says which system and company it is. */
export function useJobSources(api: DesktopApi) {
  const companies = shallowRef<JobBoardView[]>([]);
  const followed = shallowRef<JobSearchState["companies"]>([]);
  const address = shallowRef("");
  const busy = shallowRef(false);
  const error = shallowRef<string>();
  const full = computed(() => companies.value.length >= MAX_JOB_SOURCES);
  /** Followed companies that are one click away. */
  const offered = computed(() => followed.value.filter(({ pageUrl }) => !companies.value.some((item) => item.pageUrl === pageUrl)));

  async function load(): Promise<void> {
    try { followed.value = (await api.jobSearch.state()).companies; } catch { /* Pasting an address still works. */ }
  }
  /** Resolves to false when the address could not be used; `error` says why. */
  async function add(value = address.value): Promise<boolean> {
    if (busy.value || full.value || !value.trim()) return false;
    busy.value = true;
    error.value = undefined;
    try {
      const found = await api.jobSearch.board(value.trim());
      if (!companies.value.some(({ pageUrl }) => pageUrl === found.pageUrl)) companies.value = [...companies.value, found];
      if (value === address.value) address.value = "";
      return true;
    } catch (cause) {
      error.value = desktopErrorMessage(cause);
      return false;
    } finally { busy.value = false; }
  }
  function remove(pageUrl: string): void {
    companies.value = companies.value.filter((item) => item.pageUrl !== pageUrl);
  }
  /** An address that was typed but not added yet counts too. */
  async function settle(): Promise<JobBoardView[] | undefined> {
    if (address.value.trim() && !full.value && !await add()) return undefined;
    if (!companies.value.length) error.value = "请先加一家公司的招聘页";
    return companies.value.length ? companies.value : undefined;
  }
  return { companies, offered, address, busy, error, full, load, add, remove, settle };
}
