import type {
  JobFilter,
  RepositorySort,
  RepositoryView,
  ResumeFilter,
} from "./job-repository-filter";

export interface JobRepositoryNavigationState {
  view: RepositoryView;
  query: string;
  jobFilter: JobFilter;
  resumeFilter: ResumeFilter;
  sort: RepositorySort;
  selectedJdId: string | null;
  selectedResumeId: string | null;
  detailOpen: boolean;
}

export function defaultJobRepositoryNavigation(view: RepositoryView): JobRepositoryNavigationState {
  return {
    view,
    query: "",
    jobFilter: "",
    resumeFilter: "",
    sort: "recent",
    selectedJdId: null,
    selectedResumeId: null,
    detailOpen: false,
  };
}
