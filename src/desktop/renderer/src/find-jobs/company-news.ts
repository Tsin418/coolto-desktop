/** New jobs at followed companies, as the today page tells them, and the way to them. */
import type { DesktopApi, JobSearchState } from "../../../shared/types.js";

/** Where the job search stands; it is left and come back to, to apply or from the today page. */
export const searchPlace: { view: "results" | "companies"; jobId: string | undefined; fromNews: boolean } =
  { view: "results", jobId: undefined, fromNews: false };

export function companiesWithNews(state: JobSearchState): string[] {
  return state.companies.filter(({ newCount }) => newCount > 0).map(({ id }) => id);
}

/** The count of the latest state; `show` hears of it now and whenever it changes. Returns the way to stop. */
export function readCompanyNews(api: DesktopApi, show: (count: number) => void): () => void {
  const tell = (state: JobSearchState) => show(state.companies.reduce((sum, { newCount }) => sum + newCount, 0));
  let changed = false;
  const stop = api.jobSearch.onChanged((state) => { changed = true; tell(state); });
  // Without the state there is nothing to tell; the today page has other things to show.
  void api.jobSearch.state().then((state) => { if (!changed) tell(state); }).catch(() => undefined);
  return stop;
}

/** The job search opens at the followed companies; what is new there counts as seen once it is left. */
export function openCompanyNews(): void {
  Object.assign(searchPlace, { view: "companies", jobId: undefined, fromNews: true });
}
