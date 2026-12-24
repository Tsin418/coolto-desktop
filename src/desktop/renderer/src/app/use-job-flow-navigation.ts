import { ref } from "vue";

import type { ApplicationCreateInput } from "@desktop/types";
import {
  defaultJobRepositoryNavigation,
  type JobRepositoryNavigationState,
} from "../job-assets/job-repository-navigation";
import type { RepositoryView } from "../job-assets/job-repository-filter";
import type {
  TrackerAssetTarget,
  TrackerNavigationContext,
} from "../tracker/tracker-navigation";
import type { Pages } from "./use-pages";

/** The ways between a job, a resume and the applications that belong to them. */
export function useJobFlowNavigation(
  pages: Pick<Pages, "activeView" | "showFindJobs" | "showMaterials" | "showPage">,
) {
  /** The jobs and the resumes are on two pages; each keeps its own search and selection. */
  const repositoryNavigation = ref<Record<RepositoryView, JobRepositoryNavigationState>>({
    jobs: defaultJobRepositoryNavigation("jobs"),
    resumes: defaultJobRepositoryNavigation("resumes"),
  });
  /** Changes when a job or resume is opened from elsewhere: the list then starts at it. */
  const repositoryVisit = ref(0);
  const trackerContext = ref<TrackerNavigationContext>({});

  function showTracker(context: TrackerNavigationContext): void {
    trackerContext.value = context;
    pages.showPage("tracker");
  }

  function openRepositoryTracker(
    from: RepositoryView,
    asset?: TrackerAssetTarget,
    create?: Partial<ApplicationCreateInput>,
  ): void {
    showTracker({
      ...(asset ? { asset } : {}),
      ...(create ? { create } : {}),
      returnToRepository: { ...repositoryNavigation.value[from] },
    });
  }

  function closeTracker(): void {
    const from = trackerContext.value.returnToRepository?.view;
    trackerContext.value = {};
    if (from) showRepository(from);
    else pages.activeView.value = "chat";
  }

  function updateRepositoryNavigation(state: JobRepositoryNavigationState): void {
    repositoryNavigation.value[state.view] = { ...state };
  }

  /** Makes one job or resume the selected one, whatever was searched for in its list before. */
  function selectAsset(kind: "jd" | "resume", id: string, detailOpen: boolean): RepositoryView {
    const view = kind === "jd" ? "jobs" : "resumes";
    repositoryNavigation.value[view] = {
      ...defaultJobRepositoryNavigation(view),
      sort: repositoryNavigation.value[view].sort,
      ...(kind === "jd" ? { selectedJdId: id } : { selectedResumeId: resumeEntryId(id) }),
      detailOpen,
    };
    repositoryVisit.value += 1;
    return view;
  }

  /** Opens one job or resume in its list. The id of a resume may be that of its list entry. */
  function openAsset(kind: "jd" | "resume", id: string): void {
    const view = selectAsset(kind, id, true);
    trackerContext.value = {};
    showRepository(view);
  }

  /** Jobs saved from a search: the user goes on searching, and finds them selected in the list. */
  function jobsSaved(jdIds: string[]): void {
    if (jdIds[0]) selectAsset("jd", jdIds[0], false);
  }

  function showRepository(view: RepositoryView): void {
    if (view === "jobs") pages.showFindJobs("mine");
    else pages.showMaterials("resumes");
  }

  return {
    closeTracker,
    jobsSaved,
    openAsset,
    openDeliveryResumeFile: (fileId: string) => openAsset("resume", `delivery:${fileId}`),
    openRepositoryTracker,
    repositoryNavigation,
    repositoryVisit,
    showTracker,
    trackerContext,
    updateRepositoryNavigation,
  };
}

/** An application keeps the id of a saved resume; the list also holds drafts and files, and says which. */
function resumeEntryId(id: string): string {
  return id.includes(":") ? id : `cloud:${id}`;
}
