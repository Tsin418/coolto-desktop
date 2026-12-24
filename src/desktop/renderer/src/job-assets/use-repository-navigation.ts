import { computed, ref, watch, type Ref } from "vue";

import type { JobRepositorySnapshot } from "@desktop/types";
import {
  appliedWithoutText,
  filterJds,
  filterResumes,
  tuckedAway,
  type JobFilter,
  type RepositorySort,
  type ResumeFilter,
} from "./job-repository-filter.js";
import { NO_DIRECTION, rankJobs, type JobDirection } from "../apply/apply-priority.js";
import type { JobRepositoryNavigationState } from "./job-repository-navigation.js";

/** What is searched for, filtered and selected in the list of jobs or of resumes. */
export function useRepositoryNavigation(
  start: JobRepositoryNavigationState,
  snapshot: Ref<JobRepositorySnapshot>,
  changed: (state: JobRepositoryNavigationState) => void,
  /** The roles and cities the user wants, for the order to apply in. */
  direction: Ref<JobDirection> = ref(NO_DIRECTION),
) {
  const { view } = start;
  const query = ref(start.query);
  const jobFilter = ref<JobFilter>(start.jobFilter);
  const resumeFilter = ref<ResumeFilter>(start.resumeFilter);
  const sort = ref<RepositorySort>(start.sort);
  const selectedJdId = ref<string | null>(start.selectedJdId);
  const selectedResumeId = ref<string | null>(start.selectedResumeId);
  const detailOpen = ref(start.detailOpen);

  const listed = computed(() => filterJds(snapshot.value.jds, query.value, jobFilter.value, sort.value));
  /** Why a job stands where it does; only jobs still to apply for have an answer. */
  const ranked = computed(() => sort.value === "priority" && view === "jobs"
    ? rankJobs(listed.value.filter((jd) => !jd.applications.length), direction.value) : []);
  const reasons = computed(() => new Map(ranked.value.map(({ id, reason }) => [id, reason])));
  const jds = computed(() => {
    if (!ranked.value.length) return listed.value;
    const at = new Map(ranked.value.map(({ id }, index) => [id, index]));
    // Those applied for already follow, in the order they had.
    return [...listed.value].sort((left, right) => (at.get(left.id) ?? at.size) - (at.get(right.id) ?? at.size));
  });
  const resumes = computed(() =>
    filterResumes(snapshot.value.resumes, query.value, resumeFilter.value, sort.value));

  /** The line about the group: over the list of all jobs and over the group, not over a search. */
  const tuckedNote = computed(() => {
    const here = view === "jobs" && !query.value.trim();
    return {
      count: here && !jobFilter.value ? tuckedAway(snapshot.value.jds) : 0,
      open: here && jobFilter.value === "applied_without_text",
    };
  });

  function filterJobs(value: JobFilter): void {
    jobFilter.value = value;
    // A job the new list does not have is not remembered: the next visit would go back to it.
    if (selectedJdId.value && !jds.value.some(({ id }) => id === selectedJdId.value)) {
      selectedJdId.value = null;
      detailOpen.value = false;
    }
  }

  function clearFilters(): void {
    query.value = "";
    if (view === "jobs") filterJobs("");
    else resumeFilter.value = "";
  }

  function selectJd(id: string): void { selectedJdId.value = id; detailOpen.value = true; }
  function selectResume(id: string): void { selectedResumeId.value = id; detailOpen.value = true; }

  /** Shows one job or resume whatever is searched for or filtered now; archived ones have a list of their own. */
  function showJd(id: string): void {
    query.value = "";
    const jd = snapshot.value.jds.find((item) => item.id === id);
    jobFilter.value = jd?.archived ? "archived"
      : jd && tuckedAway(snapshot.value.jds) && appliedWithoutText(jd) ? "applied_without_text" : "";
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
    clearFilters, detailOpen, filterJobs, jds, jobFilter, query, reasons, resumeFilter, resumes, selectJd, selectResume,
    selectedJdId, selectedResumeId, showJd, showResume, sort, tuckedNote, view,
  };
}
