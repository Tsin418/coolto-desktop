import { JobSearch } from "../../../job-search/search.js";
import type { JobSearchState } from "../../shared/types.js";
import type { UserServices } from "../user-services.js";
import { ElectronSearchStateStore } from "./electron-search-state-store.js";
import { companyBoards, jobFetcher } from "./job-boards.js";
import { JobSearchService } from "./job-search-service.js";

export function createJobSearchService(
  services: UserServices, isOpen: () => boolean, onChanged: (state: JobSearchState) => void,
): JobSearchService {
  return new JobSearchService({
    fetcher: jobFetcher, search: new JobSearch(jobFetcher), boards: companyBoards,
    store: new ElectronSearchStateStore(services.apiBaseUrl, services.ownerId),
    library: services.jds, applications: services.applications, isOpen, onChanged,
  });
}
