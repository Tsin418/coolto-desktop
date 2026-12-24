import { computed, ref, watch, type Ref } from "vue";

import type { JobRepositorySnapshot } from "@desktop/types";
import {
  filterJds,
  filterResumes,
  type JobFilter,
  type RepositorySort,
  type ResumeFilter,
} from "./job-repository-filter.js";
import type { JobRepositoryNavigationState } from "./job-repository-navigation.js";

/** What is searched for, filtered and selected in the list of jobs or of resumes. */
export function useRepositoryNavigation(
  start: JobRepositoryNavigationState,
  snapshot: Ref<JobRepositorySnapshot>,
  changed: (state: JobRepositoryNavigationState) => void,
) {
  const { view } = start;
  const query = ref(start.query);
  const jobFilter = ref<JobFilter>(start.jobFilter);
  const resumeFilter = ref<ResumeFilter>(start.resumeFilter);
  const sort = ref<RepositorySort>(start.sort);
  const selectedJdId = ref<string | null>(start.selectedJdId);
  const selectedResumeId = ref<string | null>(start.selectedResumeId);
  const detailOpen = ref(start.detailOpen);

  const jds = computed(() => filterJds(snapshot.value.jds, query.value, jobFilter.value, sort.value));
  const resumes = computed(() =>
    filterResumes(snapshot.value.resumes, query.value, resumeFilter.value, sort.value));

  function clearFilters(): void {
    query.value = "";
    if (view === "jobs") jobFilter.value = "";
    else resumeFilter.value = "";
  }

  function selectJd(id: string): void { selectedJdId.value = id; detailOpen.value = true; }
  function selectResume(id: string): void { selectedResumeId.value = id; detailOpen.value = true; }

  /** Shows one job or resume whatever is searched for or filtered now; archived ones have a list of their own. */
  function showJd(id: string): void {
    query.value = "";
    jobFilter.value = snapshot.value.jds.find((jd) => jd.id === id)?.archived ? "archived" : "";
    selectJd(id);
  }

  function showResume(entryId: string): void {
    const entry = snapshot.value.resumes.find((item) => item.entry.entryId === entryId)?.entry;
    query.value = "";
    resumeFilter.value = entry?.cloud?.status === "archived" ? "archived" : "";
    selectResume(entryId);
  }

  /** Whoever opened the list at one item did not know whether it is archived. */
  const stop = watch(snapshot, () => {
    stop();
    const { jds: allJds, resumes: allResumes } = snapshot.value;
    const [jdId, resumeId] = [selectedJdId.value, selectedResumeId.value];
    if (view === "jobs" && allJds.some(({ id }) => id === jdId) &&
      !jds.value.some(({ id }) => id === jdId)) showJd(jdId!);
    if (view === "resumes" && allResumes.some(({ entry }) => entry.entryId === resumeId) &&
      !resumes.value.some(({ entry }) => entry.entryId === resumeId)) showResume(resumeId!);
  }, { flush: "sync" });

  watch([query, jobFilter, resumeFilter, sort, selectedJdId, selectedResumeId, detailOpen], () => changed({
    view, query: query.value, jobFilter: jobFilter.value, resumeFilter: resumeFilter.value,
    sort: sort.value, selectedJdId: selectedJdId.value, selectedResumeId: selectedResumeId.value,
    detailOpen: detailOpen.value,
  }));

  return {
    clearFilters, detailOpen, jds, jobFilter, query, resumeFilter, resumes, selectJd, selectResume,
    selectedJdId, selectedResumeId, showJd, showResume, sort, view,
  };
}
