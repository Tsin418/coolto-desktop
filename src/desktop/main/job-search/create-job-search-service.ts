import { net } from "electron";

import { CompanyBoards } from "../../../job-search/board-reader.js";
import { PoliteJobFetcher } from "../../../job-search/job-reader.js";
import { JobSearch } from "../../../job-search/search.js";
import { fetchPublicHttpsPage } from "../../../net/fetch-public-https-text.js";
import type { JobSearchState } from "../../shared/types.js";
import type { UserServices } from "../user-services.js";
import { ElectronSearchStateStore } from "./electron-search-state-store.js";
import { JobSearchService } from "./job-search-service.js";

export function createJobSearchService(
  services: UserServices, isOpen: () => boolean, onChanged: (state: JobSearchState) => void,
): JobSearchService {
  // The browser's network stack follows the system proxy, which many overseas boards need.
  const fetcher = new PoliteJobFetcher((url, init) => net.fetch(url, init));
  return new JobSearchService({
    fetcher, search: new JobSearch(fetcher),
    boards: new CompanyBoards(fetcher, (url) => fetchPublicHttpsPage(url)),
    store: new ElectronSearchStateStore(services.apiBaseUrl, services.ownerId),
    library: services.jds, isOpen, onChanged,
  });
}
