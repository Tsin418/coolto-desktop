import { computed, onBeforeUnmount, reactive, shallowRef } from "vue";

import type { DesktopApi, FoundJobView, JobSearchState } from "../../../shared/types.js";
import { desktopErrorMessage } from "../chat/desktop-error-message.js";

/** Companies whose careers pages are read again from time to time. */
export function useFollowedCompanies(api: DesktopApi) {
  const state = shallowRef<JobSearchState>();
  const address = shallowRef("");
  const filter = reactive({ keyword: "", city: "" });
  /** What is being worked on: "add", "filter", "all" or the id of a company. */
  const busy = shallowRef("");
  const error = shallowRef<string>();

  const stop = api.jobSearch.onChanged((next) => { state.value = next; });
  onBeforeUnmount(stop);

  async function load(): Promise<void> {
    state.value = await api.jobSearch.state();
    Object.assign(filter, state.value.companyFilter);
  }

  async function run(name: string, action: () => Promise<JobSearchState>): Promise<boolean> {
    if (busy.value) return false;
    busy.value = name; error.value = undefined;
    try { state.value = await action(); return true; }
    catch (cause) { error.value = desktopErrorMessage(cause); return false; }
    finally { busy.value = ""; }
  }

  /** `wanted` narrows the first company to what the user just searched for. */
  async function follow(value: string, wanted?: { keyword: string; city: string }): Promise<void> {
    const first = !state.value?.companies.length && !filter.keyword && !filter.city && wanted;
    if (first && (wanted.keyword || wanted.city)) {
      Object.assign(filter, { keyword: wanted.keyword.trim(), city: wanted.city.trim() });
      if (!await run("add", () => api.jobSearch.setCompanyFilter({ ...filter }))) return;
    }
    if (await run("add", () => api.jobSearch.follow(value)) && value === address.value) address.value = "";
  }

  function patch(ids: readonly string[], change: Partial<FoundJobView>): void {
    if (!state.value) return;
    state.value = { ...state.value, companies: state.value.companies.map((company) => ({
      ...company, jobs: company.jobs.map((job) => ids.includes(job.id) ? { ...job, ...change } : job),
    })) };
  }

  const newCount = computed(() => (state.value?.companies ?? []).reduce((sum, company) => sum + company.newCount, 0));
  return {
    state, address, filter, busy, error, newCount, load, follow, patch,
    unfollow: (id: string) => run(id, () => api.jobSearch.unfollow(id)),
    check: (id?: string) => run(id ?? "all", () => api.jobSearch.check(id)),
    seen: (id: string) => run(id, () => api.jobSearch.seen(id)),
    setWatch: (watch: boolean) => run("watch", () => api.jobSearch.setWatch(watch)),
    applyFilter: () => run("filter", () => api.jobSearch.setCompanyFilter({ keyword: filter.keyword.trim(), city: filter.city.trim() })),
  };
}
