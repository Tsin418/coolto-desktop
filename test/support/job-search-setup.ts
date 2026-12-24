import type { JdFormInput, JdWriteProposal } from "../../src/jd/library-types.js";
import { findDuplicateJd } from "../../src/jd/duplicates.js";
import { CompanyBoards } from "../../src/job-search/board-reader.js";
import { JobSearch } from "../../src/job-search/search.js";
import type { SavedSearchState, SearchStateStore } from "../../src/job-search/search-state.js";
import { JobSearchService } from "../../src/desktop/main/job-search/job-search-service.js";
import type { JobSearchState } from "../../src/desktop/shared/types.js";
import { fakeJobSites } from "./job-source-fixtures.js";

type Library = ConstructorParameters<typeof JobSearchService>[0]["library"];

function jobLibrary() {
  const items: Array<JdFormInput & { id: string }> = [];
  const prepared = new Map<string, JdFormInput & { id?: string }>();
  const library = {
    listJds: async () => ({ items }),
    proposals: {
      prepareCreate: async (input: JdFormInput) => {
        const id = `proposal-${prepared.size}`;
        prepared.set(id, input);
        return { id, duplicate: findDuplicateJd(input, items) } as JdWriteProposal;
      },
      prepareUpdate: async (jdId: string, input: JdFormInput) => {
        const id = `proposal-${prepared.size}`;
        prepared.set(id, { ...input, id: jdId });
        return { id, duplicate: null } as JdWriteProposal;
      },
      execute: async (id: string) => {
        const changed = items.find((item) => item.id === prepared.get(id)!.id);
        if (changed) return { jdId: Object.assign(changed, prepared.get(id)).id, title: changed.title, kind: "update" as const };
        const jd = { ...prepared.get(id)!, id: `jd-${items.length + 1}` };
        items.push(jd);
        return { jdId: jd.id, title: jd.title, kind: "create" as const };
      },
    },
  } as unknown as Library;
  return { items, library };
}

/** One user's job search with saved replies of the sites, a list of saved jobs and a clock. */
export function setup(replies: Parameters<typeof fakeJobSites>[0], page = "<html></html>", broken: Partial<SearchStateStore> = {}) {
  const clock = { now: new Date("2026-12-24T08:00:00Z") };
  const sites = fakeJobSites(replies);
  const jobs = jobLibrary();
  const stored: { value?: SavedSearchState } = {};
  const changes: JobSearchState[] = [];
  const open = { value: true };
  const applications: Array<{ jdId: string | null; pendingConfirmation: boolean }> = [];
  const make = () => new JobSearchService({
    fetcher: sites.fetcher, search: new JobSearch(sites.fetcher, () => clock.now.getTime()),
    boards: new CompanyBoards(sites.fetcher, async (url) => ({ url: new URL(url), body: page, cut: false }), () => clock.now.getTime()),
    store: { read: async () => structuredClone(stored.value), write: async (state) => { stored.value = structuredClone(state); }, ...broken },
    library: jobs.library, applications: { listApplications: async () => ({ items: applications }) }, isOpen: () => open.value, onChanged: (state) => { changes.push(state); }, now: () => clock.now,
  });
  return { clock, sites, jobs, stored, changes, open, applications, make, service: make() };
}
