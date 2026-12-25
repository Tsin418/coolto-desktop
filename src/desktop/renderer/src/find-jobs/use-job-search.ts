import { computed, onBeforeUnmount, reactive, shallowRef } from "vue";

import type { DesktopApi, FoundJobView, JobSearchQuery, JobSearchResult, JobSiteLink } from "../../../shared/types.js";
import { desktopErrorMessage } from "../chat/desktop-error-message.js";
import { COMPANY_SITE, FOLLOWED_SOURCES } from "../../../../job-search/types.js";
import { type JobListFilter, shownJobs } from "./job-list-filter.js";

/** The search form, its results and what the user narrows them to. */
export function useJobSearch(api: DesktopApi) {
  const form = reactive<JobSearchQuery>({ keyword: "", city: "", kind: "social" });
  const filter = reactive<JobListFilter>({ updated: "any", years: "any", pay: "any", source: "", dismissed: false });
  /** From the profile; null when it says nothing. */
  const myYears = shallowRef<number | null>(null);
  const result = shallowRef<JobSearchResult>();
  const sites = shallowRef<JobSiteLink[]>([]);
  const searching = shallowRef(false);
  const error = shallowRef<string>();
  let current = "";
  let sitesFor = "";

  const query = (): JobSearchQuery => ({ keyword: words(form.keyword), city: words(form.city), kind: form.kind });
  const stop = api.jobSearch.onProgress((next) => {
    if (!searching.value || JSON.stringify(next.query) !== current) return;
    result.value = next;
    if (next.done) searching.value = false;
  });
  onBeforeUnmount(stop);

  /** The last search with its jobs, or on the first visit what the profile says about the wanted job. */
  async function prepare(): Promise<void> {
    void api.profile.get().then((profile) => { myYears.value = profile?.yearsOfExperience ?? null; }).catch(() => undefined);
    const last = await api.jobSearch.last();
    const wanted = last?.query ?? (await api.jobSearch.state()).lastQuery ?? await wishes(api);
    if (!touched()) {
      Object.assign(form, wanted);
      if (last) { current = JSON.stringify(query()); result.value = last; searching.value = !last.done; }
    }
    await loadSites();
  }
  const touched = () => Boolean(form.keyword || form.city);

  async function search(refresh = false): Promise<void> {
    const asked = query();
    if (!asked.keyword) { error.value = "请先填写岗位或关键词"; return; }
    // Other words replace a search that is still running; the same ones only wait for it.
    if (searching.value && JSON.stringify(asked) === current) return;
    const mine = current = JSON.stringify(asked);
    searching.value = true; error.value = undefined; filter.source = "";
    // The next results may name their pay in another currency.
    filter.pay = "any";
    if (result.value && JSON.stringify(result.value.query) !== mine) result.value = undefined;
    void loadSites();
    try {
      const found = await api.jobSearch.search({ query: asked, refresh });
      if (current === mine) result.value = found;
    } catch (cause) {
      if (current === mine) error.value = desktopErrorMessage(cause);
    } finally {
      if (current === mine) searching.value = false;
    }
  }

  async function loadSites(): Promise<void> {
    const asked = query();
    const mine = sitesFor = JSON.stringify(asked);
    // The addresses are made on this computer; without them the page still works.
    const links = await api.jobSearch.sites(asked).catch(() => []);
    if (sitesFor === mine) sites.value = links;
  }

  /** Changes jobs in the list without a new search. */
  function patch(ids: readonly string[], change: Partial<FoundJobView>): void {
    if (!result.value) return;
    result.value = { ...result.value, jobs: result.value.jobs.map((job) => ids.includes(job.id) ? { ...job, ...change } : job) };
  }

  const jobs = computed(() => shownJobs(result.value?.jobs ?? [], filter, filter.source === FOLLOWED_SOURCES
    ? COMPANY_SITE : result.value?.sources.find(({ id }) => id === filter.source)?.name));
  const hidden = computed(() => (result.value?.jobs ?? []).filter((job) => job.dismissed).length);
  return { form, filter, myYears, result, sites, searching, error, jobs, hidden, prepare, search, loadSites, patch };
}

async function wishes(api: DesktopApi): Promise<JobSearchQuery> {
  const profile = await api.profile.get().catch(() => undefined);
  return {
    keyword: profile?.targetRoles[0]?.slice(0, 100) ?? "", city: profile?.targetLocations[0]?.slice(0, 100) ?? "",
    kind: profile?.careerStage === "student" ? "campus" : "social",
  };
}

/** As the main process hands them back, so an answer is recognised as the one to this search. */
function words(typed: string): string { return typed.trim().replace(/\s+/gu, " "); }
